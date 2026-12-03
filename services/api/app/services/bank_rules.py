"""Connect your bank: the rules and the simulated open banking provider, with no database or network
(app/services/bank.py persists the connection and talks to the provider through
app/services/bank_provider.py; the in-browser demo runtime uses the simulated provider directly).

The connection record (sealed on the application as `bank_sealed`) is a plain JSON dict:

    {"provider": "simulated", "ref": "sim_…", "status": "pending" | "connected",
     "institutions": ["cba"], "months": 6, "startedAt": "…", "connectedAt": "…", "redirectUrl": None}

Only the provider's answer sets the application's verified bank data (bank_connected / bank_conduct):
the customer's own claim (journey state bankConnected / bankConduct) is always dropped by the hardening
(journey_core.SERVER_OWNED)."""

from __future__ import annotations

import secrets
from typing import Any

from app.core.errors import ApiError

MONTHS = (3, 6, 12)

# The simulated provider's institutions (a real provider lists its own).
SIMULATED_INSTITUTIONS = [
    {"id": "cba", "name": "Commonwealth Bank"},
    {"id": "anz", "name": "ANZ"},
    {"id": "nab", "name": "NAB"},
    {"id": "wbc", "name": "Westpac"},
    {"id": "ing", "name": "ING"},
    {"id": "mqg", "name": "Macquarie Bank"},
    {"id": "ben", "name": "Bendigo Bank"},
    {"id": "boq", "name": "Bank of Queensland"},
    {"id": "sun", "name": "Suncorp Bank"},
    {"id": "ubank", "name": "ubank"},
]

SIMULATED = {"id": "simulated", "name": "Simulated bank connection", "simulated": True}


def check_can_connect(app_status: str) -> None:
    if app_status == "withdrawn":
        raise ApiError(409, "application_locked", "This application has been withdrawn, so you can't connect a bank.")


def check_connect(institutions: list[str], months: int, consent: bool, available: list[dict[str, Any]]) -> list[str]:
    """The request is complete; returns the institution ids in a stable order."""
    if not consent:
        raise ApiError(422, "consent_required", "Tick the box to agree to share your bank data, then try again.", {"field": "consent"})
    known = {i["id"] for i in available}
    chosen = [i for i in dict.fromkeys(institutions) if i in known]
    if not chosen:
        raise ApiError(422, "institution_required", "Choose your bank, then try again.", {"field": "institutions"})
    if months not in MONTHS:
        raise ApiError(422, "invalid_months", "Choose 3, 6 or 12 months of transactions.", {"field": "months"})
    return chosen


def new_ref(provider_id: str) -> str:
    return f"{provider_id[:3]}_{secrets.token_urlsafe(12)}"


def simulated_result(institutions: list[str]) -> dict[str, Any]:
    """What the simulated provider 'finds': clean conduct, no real data."""
    return {"conduct": "clean", "institutions": institutions}


def view(provider: dict[str, Any], record: dict[str, Any] | None, available: list[dict[str, Any]]) -> dict[str, Any]:
    """GET / POST / DELETE …/bank response (BankConnectionView)."""
    r = record or {}
    status = r.get("status") or "not_connected"
    names = {i["id"]: i["name"] for i in available}
    return {
        "provider": {"id": provider["id"], "name": provider["name"], "simulated": bool(provider["simulated"])},
        "status": status,
        "institutions": [{"id": i, "name": names.get(i, i)} for i in r.get("institutions") or []] if status != "not_connected" else [],
        "months": r.get("months") if status != "not_connected" else None,
        "connectedAt": r.get("connectedAt") if status == "connected" else None,
        "redirectUrl": r.get("redirectUrl") if status == "pending" else None,
        "available": available,
    }
