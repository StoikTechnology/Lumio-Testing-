"""Access checks behind the request dependencies (app/api/deps.py) with no framework or database:
resume tokens, director / joint-applicant links and portal sessions, and staff roles. The in-browser
demo runtime (app/demo) applies the same checks to its in-memory records."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.core.digest import sha256, token_matches
from app.core.errors import ApiError


def bearer(authorization: str | None) -> str | None:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    return authorization[7:].strip()


def check_application(app: Any, authorization: str | None) -> None:
    """The application (any object with token_hash, or None) matches the resume token (Authorization: Bearer)."""
    if app is None or not token_matches(bearer(authorization), app.token_hash):
        # Same answer for "unknown" and "wrong token" — don't reveal which applications exist.
        raise ApiError(401, "unauthorized", "We couldn't find your application. Open your application link again to continue.")


def check_party_token(x_party_token: str | None) -> str:
    """The X-Party-Token header is present; returns its hash (the lookup key)."""
    if not x_party_token:
        raise ApiError(401, "unauthorized", "Open the secure link we sent you to continue.")
    return sha256(x_party_token)


def check_party_link(party: Any, now: datetime) -> None:
    """The link belongs to a party (None: unknown token) and hasn't expired."""
    if party is None:
        raise ApiError(401, "unauthorized", "This link doesn't work. Ask the person who invited you to send you a new one.")
    if party.token_expires_at < now:
        raise ApiError(401, "link_expired", "This link has expired. Ask the person who invited you to send you a new one.")


def check_portal_session(party: Any, x_portal_session: str | None, now: datetime) -> None:
    """The second factor: a session from a verified one-time code (X-Portal-Session)."""
    if not x_portal_session or not party.session_hash or not token_matches(x_portal_session, party.session_hash):
        raise ApiError(401, "code_required", "Enter the verification code we sent to your mobile.")
    if party.session_expires_at is None or party.session_expires_at < now:
        raise ApiError(401, "session_expired", "Your session has ended. Enter a new verification code to continue.")


@dataclass(frozen=True)
class Staff:
    name: str
    role: str  # broker · manager · admin

    def require(self, *roles: str) -> None:
        if self.role not in roles and self.role != "admin":
            raise ApiError(403, "forbidden", f"Requires role: {', '.join(roles)}")


def staff_directory(staff_tokens: str) -> dict[str, Staff]:
    """STAFF_TOKENS ("token:name:role,…") → {sha256(token): Staff}."""
    out = {}
    for entry in staff_tokens.split(","):
        parts = entry.strip().split(":")
        if len(parts) == 3 and parts[0]:
            out[sha256(parts[0])] = Staff(name=parts[1], role=parts[2])
    return out


def check_staff(directory: dict[str, Staff], authorization: str | None) -> Staff:
    tok = bearer(authorization)
    user = directory.get(sha256(tok)) if tok else None
    if user is None:
        raise ApiError(401, "unauthorized", "Staff credentials required")
    return user
