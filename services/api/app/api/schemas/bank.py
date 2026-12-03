"""Responses for app/api/v1/bank.py (Connect your bank: open banking consent)."""

from __future__ import annotations

from pydantic import Field

from app.api.schemas import Out


class BankProviderInfo(Out):
    id: str = Field(description="simulated | openbanking")
    name: str
    simulated: bool = Field(description="True: no bank is contacted and no real data is shared (development and the demo)")


class BankInstitution(Out):
    id: str
    name: str


class BankConnectionView(Out):
    provider: BankProviderInfo
    status: str = Field(description="not_connected | pending | connected")
    institutions: list[BankInstitution] = Field(description="The banks the customer chose")
    months: int | None = Field(description="Months of transactions shared (3, 6 or 12)")
    connectedAt: str | None
    redirectUrl: str | None = Field(description="The provider's consent page while pending (open it, then check the status again)")
    available: list[BankInstitution] = Field(description="Banks the provider can connect")
