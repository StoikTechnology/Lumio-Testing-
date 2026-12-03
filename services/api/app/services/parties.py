"""Directors / guarantors and joint applicants: private invite links and their own profiles.
The rules (codes, sessions, preview, progress, summary) are in app/services/party_rules.py."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.aion.mapping import build_section
from app.core.config import get_settings
from app.core.security import new_token, open_sealed, seal, sha256
from app.db.models import Application, Party
from app.services import jobs, journey, journey_core, party_rules
from app.services.audit import audit
from app.services.party_rules import OTP_MAX_ATTEMPTS, PORTAL_FLOW, SESSION_HOURS

__all__ = ["OTP_MAX_ATTEMPTS", "PORTAL_FLOW", "SESSION_HOURS", "invite", "new_code", "portal_context", "portal_preview", "save_party_journey", "verify_code"]


async def invite(
    session: AsyncSession, app: Application, *, ref: str, kind: str, name: str | None, email: str | None, mobile: str | None
) -> tuple[Party, str, str]:
    """Create (or re-send) a party's private link + one-time code. Returns (party, raw token, raw code).
    Both are sent to that person only (a `notify` job: email + SMS) and only stored sealed until sent."""
    s = get_settings()
    party = await session.get(Party, (app.id, ref))
    party_rules.check_invitable(party.status if party is not None else None)
    token = new_token()
    code = party_rules.new_code()
    contact = seal({"name": name, "email": email, "mobile": mobile}, aad=app.id)
    expires = datetime.now(UTC) + timedelta(days=s.party_link_ttl_days)
    if party is None:
        party = Party(
            application_id=app.id,
            ref=ref,
            kind=kind,
            contact_sealed=contact,
            token_hash=sha256(token),
            token_expires_at=expires,
            status="invited",
        )
        session.add(party)
    else:
        party.kind, party.contact_sealed, party.token_hash, party.token_expires_at = kind, contact, sha256(token), expires
        party.session_hash = party.session_expires_at = None
    party.otp_hash, party.otp_attempts = party_rules.otp_hash(token, code), 0
    link = f"{s.portal_base_url.rstrip('/')}/#party-{token}"
    jobs.enqueue(
        session,
        "notify",
        {"template": "party_invite", "name": name, "email": email, "mobile": mobile, "link": link, "code": code, "kind": kind},
        app_id=app.id,
        ref=ref,
    )
    audit(session, app_id=app.id, actor="applicant", action="party.invited", ref=ref, result=kind)
    return party, token, code


def portal_preview(app: Application, party: Party) -> dict[str, Any]:
    """What the code-entry screen may show before the second factor."""
    app_state = open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else None
    return party_rules.preview(party.kind, open_sealed(party.contact_sealed, aad=app.id), app_state, party.status, party.otp_attempts)


def verify_code(party: Party, raw_token: str, code: str) -> str:
    """Check the one-time code; on success return a portal session token (12 h)."""
    party_rules.check_code(party, raw_token, code)
    return party_rules.open_session(party)


def portal_context(app: Application, party: Party) -> dict[str, Any]:
    return party_rules.context(
        app_id=app.id,
        party=party,
        contact=open_sealed(party.contact_sealed, aad=app.id),
        app_state=open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else None,
        loan_use=app.loan_use,
        product=app.product,
        state=open_sealed(party.state_sealed, aad=app.id) if party.state_sealed else None,
    )


def new_code(session: AsyncSession, app: Application, party: Party, raw_token: str) -> tuple[dict[str, Any], str]:
    """Send me a new code, on the code screen: a fresh code by SMS to the invited mobile (a `notify` job).
    Returns (reply, raw code); the raw code goes back to the browser only in development."""
    code = party_rules.new_code_for(party, raw_token)
    contact = open_sealed(party.contact_sealed, aad=app.id)
    jobs.enqueue(session, "notify", {"template": "party_code", "mobile": contact.get("mobile"), "code": code}, app_id=app.id, ref=party.ref)
    audit(session, app_id=app.id, actor=f"party:{party.ref}", action="party.code_resent", ref=party.ref, result=party.kind)
    return party_rules.code_sent(contact, party.otp_attempts), code


async def save_party_journey(
    session: AsyncSession,
    app: Application,
    party: Party,
    screen: str,
    wire_state: dict[str, Any],
    now: datetime,
    expected_version: int | None,
) -> dict[str, Any]:
    party_rules.check_save(party.status, party.state_version, expected_version, screen)

    state = await journey.harden(session, app, wire_state, party=party)
    a, _, _ = await journey.assess(state, now)
    journey_core.check_missing(screen, state, a)

    party.state_sealed = seal(wire_state, aad=app.id)
    party.state_version += 1
    party.progress = party_rules.progress(state, screen)
    party.status = "in_progress"

    out: dict[str, Any] = {"stateVersion": party.state_version, "status": party.status, "progress": party.progress}
    if screen == "privacy":
        sections = [s for k in journey.PARTY_SECTIONS if (s := build_section(k, state, a, now))]
        journey_core.validated(sections)
        party.status, party.progress, party.completed_at = "completed", 100, datetime.now(UTC)
        party.summary = party_rules.summary(state, now)
        # This person's own applicant.* + consents sections, kept as the record the staff workspace reads.
        party.sections_sealed = seal(sections, aad=app.id)
        audit(session, app_id=app.id, actor=f"party:{party.ref}", action="party.completed", ref=party.ref, result=party.kind)
        await session.flush()
        # The main application's directors / household sections carry this person's status.
        await journey.rebuild_sections(session, app, ["directors", "household"], now)
        out.update(status="completed", progress=100)
    return out
