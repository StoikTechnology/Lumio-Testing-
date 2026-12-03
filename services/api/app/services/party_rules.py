"""Directors / guarantors and joint applicants: the rules of the private portal with no database
access (app/services/parties.py persists them). Also used by the in-browser demo runtime (app/demo).

Functions that change a party take any object with the Party attributes they use (otp_hash,
otp_attempts, session_hash, session_expires_at, status) — the SQLAlchemy row or the demo's record."""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.digest import sha256
from app.core.errors import ApiError
from app.engine.applicant_profile import build_applicant_profile
from app.engine.reference import flow_screens, screen_index

PORTAL_FLOW = "director"
OTP_MAX_ATTEMPTS = 5
SESSION_HOURS = 12


def otp_hash(token: str, code: str) -> str:
    return sha256(f"{token}:{code}")


def new_code() -> str:
    """A six-digit one-time code."""
    return f"{secrets.randbelow(10**6):06d}"


def check_invitable(existing_status: str | None) -> None:
    """A link can be (re)sent until that person has completed their profile."""
    if existing_status == "completed":
        raise ApiError(409, "party_completed", "This person has already completed their profile.")


def mask_mobile(m: str | None) -> str | None:
    d = "".join(ch for ch in (m or "") if ch.isdigit())
    return f"•••• ••• {d[-3:]}" if len(d) >= 3 else None


def business_name(app_state: dict[str, Any] | None) -> str | None:
    """The business on the main application's saved answers (entity, else trading name)."""
    if not app_state:
        return None
    b = app_state.get("business") or {}
    return b.get("entityName") or b.get("tradingName")


def preview(kind: str, contact: dict[str, Any], app_state: dict[str, Any] | None, status: str, otp_attempts: int) -> dict[str, Any]:
    """What the code-entry screen may show before the second factor."""
    return {
        "kind": kind,
        "firstName": (contact.get("name") or "").split(" ")[0] or None,
        "businessName": business_name(app_state),
        "mobileHint": mask_mobile(contact.get("mobile")),
        "status": status,
        "attemptsLeft": max(0, OTP_MAX_ATTEMPTS - otp_attempts),
    }


def context(
    *, app_id: str, party: Any, contact: dict[str, Any], app_state: dict[str, Any] | None, loan_use: str | None, product: str | None,
    state: dict[str, Any] | None,
) -> dict[str, Any]:
    """The portal's own context after both factors (PortalContext). The invite's contact details come back so
    the person's profile starts with the email and mobile the main applicant entered (they can change them)."""
    return {
        "applicationId": app_id,
        "partyRef": party.ref,
        "kind": party.kind,
        "name": contact.get("name"),
        "email": contact.get("email"),
        "mobile": contact.get("mobile"),
        "loanUse": loan_use,
        "product": product,
        "businessName": business_name(app_state),
        "status": party.status,
        "progress": party.progress,
        "stateVersion": party.state_version,
        "state": state,
        "expiresAt": party.token_expires_at.isoformat(),
    }


def check_code(party: Any, raw_token: str, code: str) -> None:
    """Check the one-time code; a wrong code counts as a failed attempt (locked after OTP_MAX_ATTEMPTS)."""
    if party.otp_attempts >= OTP_MAX_ATTEMPTS or not party.otp_hash:
        raise ApiError(423, "code_locked", "That code was entered incorrectly too many times. Ask the person who invited you to send you a new link.")
    if not secrets.compare_digest(otp_hash(raw_token, code.strip()), party.otp_hash):
        party.otp_attempts += 1
        left = OTP_MAX_ATTEMPTS - party.otp_attempts
        raise ApiError(
            401, "invalid_code", f"That code doesn't match. You have {left} attempt{'s' if left != 1 else ''} left.", {"attemptsLeft": left}
        )


def new_code_for(party: Any, raw_token: str) -> str:
    """Send me a new code: a fresh one-time code for the same link. Failed attempts are NOT reset, so
    asking for new codes never buys more guesses (OTP_MAX_ATTEMPTS per link, then a new link is needed)."""
    if party.status == "completed":
        raise ApiError(409, "party_completed", "You've already submitted your profile. You can close this page.")
    if party.otp_attempts >= OTP_MAX_ATTEMPTS:
        raise ApiError(423, "code_locked", "That code was entered incorrectly too many times. Ask the person who invited you to send you a new link.")
    code = new_code()
    party.otp_hash = otp_hash(raw_token, code)
    return code


def code_sent(contact: dict[str, Any], otp_attempts: int) -> dict[str, Any]:
    """The reply to "Send me a new code" (where it went, and the guesses left)."""
    return {"sent": True, "mobileHint": mask_mobile(contact.get("mobile")), "attemptsLeft": max(0, OTP_MAX_ATTEMPTS - otp_attempts)}


def open_session(party: Any, now: datetime | None = None) -> str:
    """After a correct code: a portal session token (SESSION_HOURS); the link counts as opened."""
    sess = secrets.token_urlsafe(32)
    party.session_hash, party.session_expires_at = sha256(sess), (now or datetime.now(UTC)) + timedelta(hours=SESSION_HOURS)
    party.otp_attempts = 0
    if party.status == "invited":
        party.status = "opened"
    return sess


def check_save(status: str, state_version: int, expected_version: int | None, screen: str) -> None:
    """A party can save a portal screen until they complete their profile."""
    if status == "completed":
        raise ApiError(409, "party_completed", "You've already submitted your profile.")
    if expected_version is not None and expected_version != state_version:
        raise ApiError(412, "version_conflict", "Your profile was updated on another device. Reload the page to see the latest version.", {"current": state_version})
    if screen not in {s["id"] for s in flow_screens(PORTAL_FLOW)}:
        raise ApiError(422, "invalid_screen", "We couldn't save that part of your profile. Reload the page and try again.")


def progress(state: dict[str, Any], screen: str) -> int:
    """Percent of the portal's screens completed (including the one just saved)."""
    portal = [s["index"] for s in flow_screens(PORTAL_FLOW)]
    done = set(state.get("completedScreens") or []) | {screen_index(screen)}
    return round(100 * len([i for i in portal if i in done]) / len(portal))


def summary(state: dict[str, Any], now: datetime) -> dict[str, Any]:
    """What the main application (and the credit team) see of a completed party: no personal detail."""
    profile = build_applicant_profile(state, now)
    return {
        "homeowner": state.get("livingStatus") in ("mortgage", "owner") or bool((state.get("assets") or {}).get("realestate")),
        "residency": state.get("residency"),
        "age": profile["applicant"].get("age"),
        "consents": len(state.get("checkedConsents") or []),
    }
