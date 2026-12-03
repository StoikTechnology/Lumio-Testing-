"""Create account: verify the customer's email and mobile with a six digit code each
(app/services/account.py; rules in app/services/account_rules.py)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import ApplicantApp, Session, rate_limit
from app.api.schemas.account import AccountCodesSent, AccountStatus
from app.services import account

router = APIRouter(prefix="/v1/applications", tags=["account"])


class SendCodesIn(BaseModel):
    email: str = Field(max_length=254)
    mobile: str = Field(max_length=20, description="04…, 4… or +614…")
    channels: list[str] = Field(
        default_factory=lambda: ["email", "mobile"], min_length=1, max_length=2, description="email and / or mobile (resend one)"
    )


class VerifyCodesIn(BaseModel):
    emailCode: str = Field(pattern=r"^\s*\d{6}\s*$")
    mobileCode: str = Field(pattern=r"^\s*\d{6}\s*$")


@router.get("/{app_id}/account", response_model=AccountStatus)
async def account_status(app: ApplicantApp) -> dict[str, Any]:
    """Whether the email and mobile on this application have been verified (masked)."""
    return account.status(app)


@router.post(
    "/{app_id}/account/codes",
    status_code=202,
    response_model=AccountCodesSent,
    response_model_exclude_unset=True,
    dependencies=[rate_limit("account-code", "rate_limit_account_code")],
)
async def send_account_codes(app: ApplicantApp, body: SendCodesIn, session: Session) -> dict[str, Any]:
    """Send a six digit code to the email and / or mobile. Limited to one send every 30 seconds and 5 an
    hour per channel. Development answers include the codes (devCodes), as the party invite does."""
    channels = [c for c in ("email", "mobile") if c in body.channels]
    try:
        return await account.send_codes(session, app, body.email, body.mobile, channels or ["email", "mobile"])
    finally:
        await session.commit()


@router.post(
    "/{app_id}/account/verify", response_model=AccountStatus, dependencies=[rate_limit("account-verify", "rate_limit_account_code")]
)
async def verify_account_codes(app: ApplicantApp, body: VerifyCodesIn, session: Session) -> dict[str, Any]:
    """Check both codes (5 attempts, 10 minute expiry). On success the email and mobile are recorded as verified."""
    try:
        return await account.verify_codes(session, app, body.emailCode, body.mobileCode)
    finally:
        await session.commit()  # keep the audit of failed attempts too
