"""Responses for app/api/v1/parties.py (invites and the director / joint-applicant portal)."""

from __future__ import annotations

from typing import Any

from pydantic import Field

from app.api.schemas import Out


class InvitePartyResponse(Out):
    partyRef: str
    status: str
    expiresAt: str
    devPartyToken: str | None = Field(default=None, description="Development only (omitted in production)")
    devCode: str | None = Field(default=None, description="Development only (omitted in production)")


class PortalPreview(Out):
    """Before the one-time code: first name, whose application, a masked mobile hint."""

    kind: str = Field(description="director | joint")
    firstName: str | None
    businessName: str | None
    mobileHint: str | None
    status: str
    attemptsLeft: int


class PortalCodeResponse(Out):
    """Send me a new code: where it went (masked) and the guesses left on this link."""

    sent: bool
    mobileHint: str | None
    attemptsLeft: int
    devCode: str | None = Field(default=None, description="Development only (omitted in production)")


class PortalVerifyResponse(Out):
    sessionToken: str
    expiresInHours: int


class PortalContext(Out):
    """The party's own context and saved answers."""

    applicationId: str
    partyRef: str
    kind: str = Field(description="director | joint")
    name: str | None
    email: str | None = Field(default=None, description="The email address on the invite (pre-fills the profile)")
    mobile: str | None = Field(default=None, description="The mobile number on the invite (pre-fills the profile)")
    loanUse: str | None
    product: str | None
    businessName: str | None
    status: str
    progress: int
    stateVersion: int
    state: dict[str, Any] | None = Field(description="Saved answers in wire format")
    expiresAt: str


class PortalSaveResponse(Out):
    stateVersion: int
    status: str = Field(description="in_progress | completed")
    progress: int
