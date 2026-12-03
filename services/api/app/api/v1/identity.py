"""Identity checks (KYC and KYB) with OrigoID: app/services/identity.py."""

from __future__ import annotations

import json
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel

from app.api.deps import ApplicantApp, Session, StaffDep, rate_limit
from app.core import cache
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import open_sealed
from app.db.models import Application
from app.services import identity
from app.services.audit import audit

router = APIRouter(tags=["identity"])
MAX_WEBHOOK_BYTES = 64 * 1024


def _state(app: Application) -> dict[str, Any]:
    return open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else {}


class SimulateIn(BaseModel):
    personId: str | None = None
    business: bool = False
    outcome: Literal["pass", "refer", "fail"] = "pass"


@router.get("/v1/applications/{app_id}/identity")
async def get_identity(app: ApplicantApp) -> dict[str, Any]:
    return identity.view(app, _state(app))


@router.post("/v1/applications/{app_id}/identity/{person_id}/start", dependencies=[rate_limit("identity", "rate_limit_journey")])
async def start(app: ApplicantApp, person_id: str, session: Session) -> dict[str, Any]:
    """Start (or resume) a person's identity check. The answer carries their OrigoID link; the applicant
    opens their own, and the API sends each other person theirs."""
    if app.status == "withdrawn":
        raise ApiError(409, "application_locked", "This application has been withdrawn.")
    await identity.start(app, _state(app), person_id)
    audit(session, app_id=app.id, actor="applicant", action="identity.started", ref=person_id)
    await session.commit()
    return identity.view(app, _state(app))


@router.post("/v1/applications/{app_id}/identity/simulate")
async def simulate(app: ApplicantApp, body: SimulateIn, session: Session) -> dict[str, Any]:
    """Development, test and the demo only: choose a simulated check's outcome."""
    s = get_settings()
    if s.identity_provider != "simulated" or s.is_production:
        raise ApiError(404, "not_found", "We couldn't find that. Check the address and try again.")
    record = identity.load(app)
    if body.business:
        b = record.get("business") or {}
        data = {"id": b.get("checkId"), "status": body.outcome, "checks": [{"name": "abn", "result": "pass"}]}
        identity.apply_result(app, "business_check.completed", data)
    else:
        person = record["people"].get(body.personId or "")
        if not person:
            raise ApiError(404, "not_found", "Start that person's check first.")
        checks = [{"name": n, "result": "pass"} for n in ("document", "face", "liveness", "dvs")] + [
            {"name": "watchlist", "result": "refer" if body.outcome == "refer" else "pass"}]
        identity.apply_result(app, "verification.completed", {"id": person["verificationId"], "status": body.outcome, "checks": checks})
    audit(session, app_id=app.id, actor="applicant", action="identity.simulated", result=body.outcome)
    await session.commit()
    return identity.view(app, _state(app))


@router.post("/v1/webhooks/origoid", status_code=204, response_model=None)
async def origoid_webhook(request: Request, session: Session,
                          origoid_signature: Annotated[str | None, Header()] = None) -> Response:
    """Results from OrigoID. Signed (HMAC SHA-256), timestamped and processed once per event id."""
    s = get_settings()
    if s.identity_provider != "origoid":
        raise ApiError(404, "not_found", "We couldn't find that. Check the address and try again.")
    body = await request.body()
    if len(body) > MAX_WEBHOOK_BYTES:
        raise ApiError(413, "too_large", "This event is too large. Send a smaller one.")
    identity.verify_signature(origoid_signature, body, s.origoid_webhook_secret)
    try:
        event = json.loads(body)
        data, kind, event_id = event["data"], str(event["type"]), str(event["id"])[:80]
        app_id = str(data["reference"]).split(":", 1)[0][:32]
    except (ValueError, KeyError, TypeError) as e:
        raise ApiError(422, "invalid_event", "This event isn't in the expected format. Check it and send it again.") from e
    if kind not in ("verification.completed", "business_check.completed"):
        return Response(status_code=204)
    seen = f"origoid-event:{event_id}"
    if await cache.exists(seen):
        return Response(status_code=204)  # a retry of an event already applied
    app = await session.get(Application, app_id)
    if app is None:
        raise ApiError(404, "not_found", "We couldn't find that application. Check the reference and send it again.")
    status = identity.apply_result(app, kind, data)
    audit(session, app_id=app.id, actor="origoid", action=f"identity.{kind.split('.')[0]}", ref=str(data.get("id"))[:64], result=status)
    await session.commit()
    # Marked only once it's saved, so a failure above leaves OrigoID's retry to apply it. Applying twice is harmless.
    await cache.set_once(seen, 7 * 24 * 3600)
    return Response(status_code=204)


@router.get("/v1/staff/applications/{app_id}/identity")
async def staff_identity(app_id: str, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Every check's result for the credit team (still no raw documents: those stay in OrigoID)."""
    app = await session.get(Application, app_id)
    if app is None:
        raise ApiError(404, "application_not_found", "That application doesn't exist.")
    return {"summary": identity.view(app, _state(app)), "record": identity.load(app)}
