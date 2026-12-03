"""
Today's lowest published rate on our panel, for the product the customer is looking at.

Every estimated rate the customer sees is compared with the lowest published rate floor across the
panel's lenders for the same matrix product (personal, secured personal, car, caravan, motorbike,
business vehicle, equipment), as at the lender matrix's sources date (Lender Metrix `asOf`).

How the floor is found (no credit logic, no internal policy):

  * the lender matrix is asked once per product for its published rate bands on a benchmark
    application from the strongest borrower (the ASIC benchmark loan of $30,000 over 5 years, a new
    asset, the top published credit band, a homeowner, full documents). The lowest floor of any
    band it returns is the panel's lowest advertised rate for that product. It is cached per product;
  * the floors of the bands in the customer's own assessment (same product) are included too, so
    the customer's estimate is never below "today's lowest rate" (some bands depend on the amount).

Published rates are public, so the rate and the lender's name are safe for the customer. The probe
never sees the customer's data and nothing here changes an engine result.
"""

from __future__ import annotations

import copy
from typing import Any

from app.engine.benchmarks import COMPARISON_BENCHMARK
from app.engine.finance import num
from app.engine.lender_metrix.defaults import DEFAULTS
from app.engine.lender_metrix.engine import LM

AS_OF: str = LM.asOf

# The strongest application the published bands are written for (the benchmark loan, new asset, top band).
_STRONGEST: dict[str, Any] = {
    "amount": COMPARISON_BENCHMARK["personal"]["amount"], "months": COMPARISON_BENCHMARK["personal"]["months"],
    "assetValue": 40000, "condition": "new", "assetAge": 0, "odometer": 0, "sale": "dealer", "green": False,
    "housing": "owner", "residency": "citizen", "employment": "payg", "currentMonths": 60, "combinedMonths": 120,
    "grossIncome": 150000, "netMonthly": 9000, "expenses": 2500, "commitments": 0, "bankruptcy": "none", "adverse": "none",
    "score": 1000, "illion": 1000, "wisrScore": 1000, "comprehensiveScore": 1000, "applyScore": 1000, "latitudeEquifax": 1000,
    "alexSoftScore": 1000, "alexHardScore": 1000, "bfsExperianScore": 1000, "bfsAssetBacked": "yes",
    "libertyGrade": "AAA", "pepperTier": "A", "brokerFee": 0,
    "abnMonths": 120, "businessMonths": 120, "gstRegistered": "yes", "gstMonths": 120,
}  # fmt: skip

_cache: dict[str, dict[str, Any] | None] = {}


def _lowest(options: list[dict[str, Any]]) -> dict[str, Any] | None:
    best: dict[str, Any] | None = None
    for o in options:
        band = o.get("rate")
        if not isinstance(band, list | tuple) or len(band) != 2:
            continue
        floor = num(band[0])
        if floor <= 0:
            continue
        if best is None or floor < best["rate"]:
            best = {"rate": round(floor, 2), "lenderName": o.get("lender") if isinstance(o.get("lender"), str) else None}
    return best


def published_floor(matrix_product: Any) -> dict[str, Any] | None:
    """The panel's lowest published rate floor for a matrix product ({rate, lenderName}), or None."""
    if not isinstance(matrix_product, str) or not matrix_product:
        return None
    if matrix_product not in _cache:
        scenario = {**DEFAULTS, **_STRONGEST, "product": matrix_product}
        if matrix_product in ("commercial", "equipment"):
            scenario["employment"] = "self"
        try:
            _cache[matrix_product] = _lowest(LM.match(copy.deepcopy(scenario)))
        except Exception:  # noqa: BLE001 — no published rate for this product: the comparison is left out
            _cache[matrix_product] = None
    found = _cache[matrix_product]
    return dict(found) if found else None


def market_low(a: dict[str, Any]) -> dict[str, Any] | None:
    """Today's lowest published rate for the product in this assessment: {rate, asOf, lenderName}."""
    if a.get("noPolicy"):
        return None
    product = (a.get("scenario") or {}).get("product")
    candidates = [x for x in (published_floor(product),) if x]
    own = _lowest([((r.get("metrix") or {}) | {"lender": (r.get("lender") or {}).get("name")}) for r in a.get("results") or []
                   if isinstance(r, dict) and isinstance(r.get("metrix"), dict)])  # fmt: skip
    if own:
        candidates.append(own)
    if not candidates:
        return None
    best = min(candidates, key=lambda x: x["rate"])
    return {"rate": best["rate"], "asOf": AS_OF, "lenderName": best.get("lenderName")}


def above_lowest(rate: Any, low: dict[str, Any] | None) -> float | None:
    """How far an estimated rate is above today's lowest rate (% p.a., 2 dp, never negative)."""
    if low is None or not isinstance(rate, int | float) or isinstance(rate, bool):
        return None
    return round(max(0.0, rate - low["rate"]), 2)
