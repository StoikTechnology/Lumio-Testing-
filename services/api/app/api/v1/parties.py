"""Invites (main applicant) and the private portal (director / joint applicant)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Header
from pydantic import BaseModel, EmailStr, Field

from app.api.deps import ApplicantApp, PartyDep, PartyLink, Session, rate_limit, remember, replay
from app.api.schemas.parties import (
    InvitePartyResponse,
    PortalCodeResponse,
    PortalContext,
    PortalPreview,
    PortalSaveResponse,
    PortalVerifyResponse,
)
from app.core.clock import engine_now
from app.core.config import get_settings
from app.db.models import Application
from app.services import parties

router = APIRouter(tags=["parties"])


class InviteIn(BaseModel):
    partyRef: str = Field(min_length=1, max_length=64, description="Director id from the journey, or 'joint'")
    kind: str = Field(pattern="^(director|joint)$")
    name: str | None = Field(default=None, max_length=160)
    email: EmailStr | None = None
    mobile: str | None = Field(default=None, max_length=20)


class PortalJourneyIn(BaseModel):
    screen: str = Field(max_length=32)
    state: dict[str, Any]
    stateVersion: int | None = None


@router.post("/v1/applications/{app_id}/parties", status_code=201, response_model=InvitePartyResponse, response_model_exclude_unset=True)
async def invite(app: ApplicantApp, body: InviteIn, session: Session) -> dict[str, Any]:
    """Send a private link. The token goes to that person only (email + SMS), never back to the applicant."""
    party, token, code = await parties.invite(
        session, app, ref=body.partyRef, kind=body.kind, name=body.name, email=body.email, mobile=body.mobile
    )
    await session.commit()
    out: dict[str, Any] = {"partyRef": party.ref, "status": party.status, "expiresAt": party.token_expires_at.isoformat()}
    if not get_settings().is_production:
        out.update(devPartyToken=token, devCode=code)  # development only, so the portal can be tried without email/SMS
    return out


class VerifyIn(BaseModel):
    code: str = Field(pattern=r"^\s*\d{6}\s*$")


@router.get("/v1/portal/preview", response_model=PortalPreview)
async def portal_preview(link: PartyLink, session: Session) -> dict[str, Any]:
    """Before the code: first name, whose application, and a masked mobile hint — nothing else."""
    app = await session.get(Application, link.application_id)
    assert app is not None
    return parties.portal_preview(app, link)


@router.post(
    "/v1/portal/code",
    status_code=202,
    response_model=PortalCodeResponse,
    response_model_exclude_unset=True,
    dependencies=[rate_limit("portal-code", "rate_limit_create")],
)
async def portal_new_code(link: PartyLink, session: Session, x_party_token: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    """Send me a new code, on the code screen (link only). Failed attempts carry over, so new codes never add guesses."""
    app = await session.get(Application, link.application_id)
    assert app is not None
    out, code = parties.new_code(session, app, link, x_party_token or "")
    await session.commit()
    if not get_settings().is_production:
        out["devCode"] = code  # development only, like the invite's devCode
    return out


@router.post("/v1/portal/verify", response_model=PortalVerifyResponse, dependencies=[rate_limit("portal-verify", "rate_limit_create")])
async def portal_verify(
    link: PartyLink, body: VerifyIn, session: Session, x_party_token: Annotated[str | None, Header()] = None
) -> dict[str, Any]:
    try:
        sess = parties.verify_code(link, x_party_token or "", body.code)
    finally:
        await session.commit()  # persist failed-attempt counts too
    return {"sessionToken": sess, "expiresInHours": parties.SESSION_HOURS}


@router.get("/v1/portal", response_model=PortalContext)
async def portal(party: PartyDep, session: Session) -> dict[str, Any]:
    app = await session.get(Application, party.application_id)
    assert app is not None
    return parties.portal_context(app, party)


@router.put("/v1/portal/journey", response_model=PortalSaveResponse, dependencies=[rate_limit("journey", "rate_limit_journey")])
async def portal_journey(
    party: PartyDep, body: PortalJourneyIn, session: Session, idempotency_key: Annotated[str | None, Header()] = None
) -> Any:
    scope = f"{party.application_id}:{party.ref}"
    if (r := await replay(scope, idempotency_key)) is not None:
        return r
    app = await session.get(Application, party.application_id)
    assert app is not None
    out = await parties.save_party_journey(session, app, party, body.screen, body.state, engine_now(), body.stateVersion)
    await session.commit()
    return await remember(scope, idempotency_key, 200, out)
