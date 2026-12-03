"""Open banking provider adapter (BANK_PROVIDER).

Every provider answers the same four calls, so the bank connection service (app/services/bank.py)
never depends on one:

    institutions()                         the banks the customer can choose
    start(app_id, institutions, months)    → ConsentStart: a consent ref and the provider's consent page
                                             (redirect_url), or a result straight away
    result(ref)                            → the analysed data once the customer has approved sharing,
                                             or None while it's still pending
    revoke(ref)                            stop sharing (Disconnect)

Providers:
  simulated    development, test and the demo. No bank is contacted and no data is shared: connecting
               marks the bank as connected with clean conduct. The API and the screen say so
               ("simulated": true). Refused in production.
  openbanking  an accredited CDR data recipient or intermediary. Set BANK_PROVIDER_URL,
               BANK_PROVIDER_CLIENT_ID, BANK_PROVIDER_CLIENT_SECRET and BANK_RETURN_URL, then implement
               the calls below under your provider agreement (as the bureau's Equifax adapter).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.core.config import get_settings
from app.core.errors import ApiError
from app.services import bank_rules

# Customer-facing: the bank step offers statement uploads instead.
UNAVAILABLE = "We can't connect to your bank right now. You can upload your bank statements instead, or try again later."


@dataclass(frozen=True)
class ConsentStart:
    ref: str
    redirect_url: str | None
    result: dict[str, Any] | None = None  # {"conduct", "institutions"} when the provider answers at once


class BankProvider:
    id = "base"
    name = "Open banking"
    simulated = False

    def info(self) -> dict[str, Any]:
        return {"id": self.id, "name": self.name, "simulated": self.simulated}

    def institutions(self) -> list[dict[str, Any]]:
        raise NotImplementedError

    async def start(self, *, app_id: str, institutions: list[str], months: int) -> ConsentStart:
        raise NotImplementedError

    async def result(self, ref: str) -> dict[str, Any] | None:
        raise NotImplementedError

    async def revoke(self, ref: str) -> None:
        raise NotImplementedError


class SimulatedProvider(BankProvider):
    id, name, simulated = bank_rules.SIMULATED["id"], bank_rules.SIMULATED["name"], True

    def institutions(self) -> list[dict[str, Any]]:
        return [dict(i) for i in bank_rules.SIMULATED_INSTITUTIONS]

    async def start(self, *, app_id: str, institutions: list[str], months: int) -> ConsentStart:
        return ConsentStart(ref=bank_rules.new_ref(self.id), redirect_url=None, result=bank_rules.simulated_result(institutions))

    async def result(self, ref: str) -> dict[str, Any] | None:
        return None

    async def revoke(self, ref: str) -> None:
        return None


class OpenBankingProvider(BankProvider):
    id, name, simulated = "openbanking", "Open banking", False

    def __init__(self) -> None:
        s = get_settings()
        if not (s.bank_provider_url and s.bank_provider_client_id and s.bank_provider_client_secret):
            # Operator fix: set BANK_PROVIDER_URL, BANK_PROVIDER_CLIENT_ID and BANK_PROVIDER_CLIENT_SECRET.
            raise ApiError(503, "bank_provider_not_configured", UNAVAILABLE)

    def institutions(self) -> list[dict[str, Any]]:
        # GET the provider's institution list (cache it): [{"id", "name"}].
        raise ApiError(503, "bank_provider_not_implemented", UNAVAILABLE)

    async def start(self, *, app_id: str, institutions: list[str], months: int) -> ConsentStart:
        # 1. OAuth client credentials → access token
        # 2. Create (or reuse) the provider's user for this application; request a consent for the chosen
        #    institutions and `months` of transactions, returning to BANK_RETURN_URL
        # 3. ConsentStart(ref=<consent id>, redirect_url=<consent page>)
        raise ApiError(503, "bank_provider_not_implemented", UNAVAILABLE)

    async def result(self, ref: str) -> dict[str, Any] | None:
        # The consent's status; once active, the provider's affordability report mapped to
        # {"conduct": "clean" | "dishonours" | "gambling", "institutions": [...]}; None while pending.
        raise ApiError(503, "bank_provider_not_implemented", UNAVAILABLE)

    async def revoke(self, ref: str) -> None:
        raise ApiError(503, "bank_provider_not_implemented", UNAVAILABLE)


def provider() -> BankProvider:
    s = get_settings()
    if s.bank_provider == "simulated":
        if s.is_production:
            raise ApiError(503, "bank_provider_simulated", UNAVAILABLE)
        return SimulatedProvider()
    return OpenBankingProvider()
