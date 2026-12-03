"""Connect your bank: the application's open banking consent (app/services/bank.py, provider adapter in
app/services/bank_provider.py). Only the provider's answer changes the verified bank data the engines use."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import ApplicantApp, Session
from app.api.schemas.bank import BankConnectionView
from app.services import bank

router = APIRouter(prefix="/v1/applications", tags=["bank"])


class BankConnectIn(BaseModel):
    institutions: list[str] = Field(min_length=1, max_length=10, description="Institution ids from `available`")
    months: int = Field(description="3, 6 or 12 months of transactions")
    consent: bool = Field(description="The customer agreed to share their bank data")


@router.get("/{app_id}/bank", response_model=BankConnectionView)
async def bank_connection(app: ApplicantApp, session: Session) -> dict[str, Any]:
    """The bank connection. A pending consent is checked with the provider, so poll this while the
    customer approves sharing on the provider's page."""
    out = await bank.status(session, app)
    await session.commit()
    return out


@router.post("/{app_id}/bank/connect", response_model=BankConnectionView)
async def connect_bank(app: ApplicantApp, body: BankConnectIn, session: Session) -> dict[str, Any]:
    """Start sharing: `pending` with the provider's consent page (redirectUrl), or `connected` straight away
    (the simulated provider)."""
    out = await bank.connect(session, app, body.institutions, body.months, body.consent)
    await session.commit()
    return out


@router.delete("/{app_id}/bank", response_model=BankConnectionView)
async def disconnect_bank(app: ApplicantApp, session: Session) -> dict[str, Any]:
    """Stop sharing and forget the verified bank data."""
    out = await bank.disconnect(session, app)
    await session.commit()
    return out
