"""Customer journey endpoints (resume-token authenticated)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Header
from pydantic import BaseModel, Field

from app.aion.mapping import SECTION_LABEL
from app.api.deps import ApplicantApp, Session, rate_limit, remember, replay
from app.api.schemas.applications import (
    AnikaExplanation,
    ApplicationCreated,
    ApplicationStatus,
    CreditSummary,
    JourneySaveResponse,
    JourneySnapshot,
    SubmitResponse,
)
from app.core import cache
from app.core.clock import engine_now
from app.core.errors import ApiError
from app.core.security import canonical, new_id, new_token, open_sealed, sha256
from app.db.models import Application
from app.services import journey, journey_core, llm_client
from app.services.audit import audit

router = APIRouter(prefix="/v1/applications", tags=["applications"])


class CreateApplication(BaseModel):
    loanUse: str | None = Field(default=None, pattern="^(personal|business)$")
    product: str | None = Field(default=None, max_length=32)
    channel: str = Field(default="lumio-web", max_length=32)


class JourneyIn(BaseModel):
    screen: str = Field(max_length=32, description="Screen id the customer just completed (contracts/reference-data/screens.json)")
    state: dict[str, Any] = Field(description="Journey state in wire format (apps/web/src/integrations/wire.ts)")
    stateVersion: int | None = Field(default=None, description="Optimistic concurrency: the stateVersion you last saw")


class SubmitIn(BaseModel):
    selectedLenderId: str | None = Field(default=None, max_length=64)


@router.post("", status_code=201, response_model=ApplicationCreated, dependencies=[rate_limit("create", "rate_limit_create")])
async def create_application(body: CreateApplication, session: Session) -> ApplicationCreated:
    token = new_token()
    app = Application(id=new_id("LUM"), token_hash=sha256(token), channel=body.channel, loan_use=body.loanUse, product=body.product)
    session.add(app)
    await session.flush()
    audit(session, app_id=app.id, actor="applicant", action="application.created", detail={"channel": body.channel})
    await session.commit()
    return ApplicationCreated(applicationId=app.id, resumeToken=token)


@router.get("/{app_id}", response_model=ApplicationStatus)
async def get_status(app: ApplicantApp) -> dict[str, Any]:
    """Status and saved sections (no personal data, no internal credit-team detail)."""
    return {
        "applicationId": app.id,
        "status": app.status,
        "stateVersion": app.state_version,
        "currentScreen": app.current_screen,
        "submittedAt": app.submitted_at.isoformat() if app.submitted_at else None,
        "credit": {"scoreBand": app.credit_score_band} if app.credit_score_band else None,
        "sections": {
            s.key: {
                "label": SECTION_LABEL.get(s.key, s.key),
                "version": s.version,
                "status": "saved",
                "savedAt": s.received_at.isoformat() if s.received_at else None,
            }
            for s in app.sections
        },
        "parties": [{"ref": p.ref, "kind": p.kind, "status": p.status, "progress": p.progress} for p in app.parties],
    }


@router.get("/{app_id}/journey", response_model=JourneySnapshot)
async def get_journey(app: ApplicantApp) -> dict[str, Any]:
    """Resume on another device: the saved answers."""
    return {
        "stateVersion": app.state_version,
        "currentScreen": app.current_screen,
        "state": open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else None,
    }


@router.put("/{app_id}/journey", response_model=JourneySaveResponse, dependencies=[rate_limit("journey", "rate_limit_journey")])
async def save_journey(
    app: ApplicantApp, body: JourneyIn, session: Session, idempotency_key: Annotated[str | None, Header()] = None
) -> Any:
    if (r := await replay(app.id, idempotency_key)) is not None:
        return r
    out = await journey.save_journey(session, app, body.screen, body.state, engine_now(), body.stateVersion)
    await session.commit()
    return await remember(app.id, idempotency_key, 200, out)


@router.post("/{app_id}/credit-check", response_model=CreditSummary)
async def credit_check(app: ApplicantApp, session: Session, idempotency_key: Annotated[str | None, Header()] = None) -> Any:
    """Normally automatic after the privacy screen; this re-runs it explicitly. Returns only the score band."""
    if (r := await replay(app.id, idempotency_key)) is not None:
        return r
    out = await journey.maybe_credit_check(session, app, force=True)
    await session.commit()
    return await remember(app.id, idempotency_key, 200, out)


@router.post("/{app_id}/submit", status_code=202, response_model=SubmitResponse)
async def submit(app: ApplicantApp, body: SubmitIn, session: Session, idempotency_key: Annotated[str | None, Header()] = None) -> Any:
    if (r := await replay(app.id, idempotency_key)) is not None:
        return r
    out = await journey.submit(session, app, engine_now(), body.selectedLenderId)
    await session.commit()
    return await remember(app.id, idempotency_key, 202, out)


ANIKA_TOPICS = journey_core.ANIKA_TOPICS


@router.get("/{app_id}/anika/{topic}", response_model=AnikaExplanation, response_model_exclude_unset=True)
async def anika(app: ApplicantApp, topic: str, session: Session) -> dict[str, Any]:
    """Anika's plain-English explanation of the customer's current estimate (LLM service, cached)."""
    journey_core.check_anika_topic(topic, bool(app.state_sealed))
    assert app.state_sealed is not None
    state = await journey.harden(session, app, open_sealed(app.state_sealed, aad=app.id))
    a, _, _ = await journey.assess(state, engine_now())
    facts = journey_core.anika_facts(journey.customer_view(a))
    key = f"anika:{topic}:{sha256(canonical(facts))}"
    if (hit := await cache.get_json(key)) is not None:
        return hit
    try:
        out = await llm_client.explain(topic, facts)
    except llm_client.LlmUnavailable as e:
        raise ApiError(503, "anika_unavailable", "Anika isn't available right now. Try again in a moment.") from e
    await cache.set_json(key, out, 3600)
    return out
