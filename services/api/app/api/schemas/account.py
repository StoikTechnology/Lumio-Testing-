"""Responses for app/api/v1/account.py (Create account: email and mobile verification codes)."""

from __future__ import annotations

from pydantic import Field

from app.api.schemas import Out


class CodeSent(Out):
    channel: str = Field(description="email | mobile")
    sentTo: str | None = Field(description="Masked destination, for example j•••@example.com or 04•• ••• 678")
    expiresInSeconds: int
    resendInSeconds: int = Field(description="Wait at least this long before asking for another code")


class DevCodes(Out):
    email: str | None = None
    mobile: str | None = None


class AccountCodesSent(Out):
    sent: list[CodeSent]
    attemptsLeft: int
    devCodes: DevCodes | None = Field(default=None, description="Development and the demo only (omitted in production)")


class AccountStatus(Out):
    verified: bool = Field(description="True once both codes were entered correctly")
    verifiedAt: str | None
    email: str | None = Field(description="The verified email, masked")
    mobile: str | None = Field(description="The verified mobile, masked")
