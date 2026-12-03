"""
Credit bureau adapter. Runs only after the applicant consents (consents.creditCheckConsent)
and identity is saved. Default enquiry is a soft quote so the applicant's file isn't
affected until they choose a lender. The browser only ever receives the score band.

Providers: simulated (deterministic from name + DOB, for testing) and equifax (stub —
implement under your subscriber agreement; illion / Experian follow the same shape).

The simulated bureau (`_simulated`) is a pure function: the in-browser demo runtime (app/demo)
calls it directly, so settings are read inside the functions that need them.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from app.core.digest import sha256
from app.core.errors import ApiError

BANDS = [(833, "Excellent"), (726, "Very good"), (622, "Good"), (510, "Average"), (0, "Below average")]  # Equifax 0–1200


def band_for(score: int) -> str:
    return next(label for floor, label in BANDS if score >= floor)


def _simulated(person: dict[str, Any]) -> dict[str, Any]:
    h = int(sha256(f"{person.get('firstName')}|{person.get('lastName')}|{person.get('dateOfBirth')}")[:8], 16)
    score = 560 + (h % 380)
    late = h % 3 if score < 640 else 0
    return {
        "bureau": "Equifax (simulated)",
        "product": "Comprehensive Consumer Score",
        "enquiryType": "soft-quote",
        "retrievedAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "score": score,
        "scoreBand": band_for(score),
        "fileAgeMonths": 24 + (h % 180),
        "enquiries": {"last6m": h % 3, "last12m": (h % 3) + ((h >> 3) % 3)},
        "defaults": [{"creditor": "Telco (sample)", "amount": 412, "listed": "2024-03-01", "status": "paid"}] if score < 600 else [],
        "judgments": [],
        "bankruptcies": [],
        "ccr": {
            "openAccounts": 1 + (h % 5),
            "totalLimits": 5000 + (h % 40) * 1000,
            "repaymentHistory24m": {"onTime": 24 * (1 + (h % 5)) - late, "late30": late, "late60plus": 0},
        },
        "identityMatch": "full",
        "reportRef": f"SIM-{h:X}",
        "simulated": True,
    }


# Customer-facing (the credit check runs inside the customer journey); the error code says which case it is.
CREDIT_CHECK_UNAVAILABLE = "We can't do the credit check right now. Try again later, or contact us if this keeps happening."


async def _equifax(person: dict[str, Any]) -> dict[str, Any]:
    from app.core.config import get_settings

    s = get_settings()
    if not (s.equifax_base_url and s.equifax_client_id and s.equifax_client_secret):
        raise ApiError(
            501,
            "bureau_not_configured",
            # Operator fix: set EQUIFAX_BASE_URL, EQUIFAX_CLIENT_ID and EQUIFAX_CLIENT_SECRET. The message reaches the customer.
            CREDIT_CHECK_UNAVAILABLE,
        )
    # 1. OAuth client-credentials → access token
    # 2. POST enquiry (quotation access) with name, DOB, current + previous address, licence number
    # 3. Map the response into the shape returned by _simulated().
    raise ApiError(501, "bureau_not_implemented", CREDIT_CHECK_UNAVAILABLE)


async def pull_credit_file(person: dict[str, Any]) -> dict[str, Any]:
    from app.core.config import get_settings

    provider = get_settings().bureau_provider
    if provider == "simulated":
        return _simulated(person)
    if provider == "equifax":
        return await _equifax(person)
    raise ApiError(501, "bureau_not_supported", CREDIT_CHECK_UNAVAILABLE)
