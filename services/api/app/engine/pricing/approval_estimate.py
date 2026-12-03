"""
APPROVAL LIKELIHOOD — customer-facing ESTIMATE (the only implementation — ported from the retired TypeScript engine/pricing/approvalEstimate.ts).

Rules-based, uncalibrated: policy fit + risk grade + completeness − outstanding
items, capped by the decision. Always shown with a disclaimer.
"""

from __future__ import annotations

from typing import Any

from ..js import get, js_max, js_min, js_round, js_str, nullish

APPROVAL_ESTIMATE = {
    "version": "UL-APPROVAL-EST-2026.10 (uncalibrated)",
    "base": 22,
    "fitWeight": 0.45,  # × policy fit (0–100)
    "grade": {"A": 20, "B": 12, "C": 2, "D": -12, "E": -30},
    "completenessWeight": 14,  # × share of scorecard on real data
    "pendingEach": 2, "pendingMax": 12,  # missing data rows
    "reviewEach": 1, "reviewMax": 8,  # "lender to confirm" / house review rows
    "houseReviewEach": 4,  # house checks in review (DSR, variance, low-doc…)
    "verifiedIncomeBonus": 4,
    "caps": {"refer": 92, "incomplete": 60, "quote": 55, "decline": 5},
    "floor": 3,
    "bands": [
        {"min": 70, "id": "high", "label": "High"},
        {"min": 45, "id": "medium", "label": "Medium"},
        {"min": 20, "id": "low", "label": "Low"},
        {"min": 0, "id": "unlikely", "label": "Unlikely"},
    ],
}


def estimate_approval(r: dict, score: dict, income: Any) -> dict:
    C = APPROVAL_ESTIMATE
    fit = nullish(r.get("approval"), 0)
    pending = nullish(get(r, "counts", "pending"), 0)
    review = nullish(get(r, "counts", "refer"), 0)
    house_reviews = len([x for x in r["rules"] if x.get("house") and x.get("result") == "review"])
    grade_id = score["grade"]["id"]
    pct = (C["base"]
           + fit * C["fitWeight"]
           + nullish(C["grade"].get(grade_id) if isinstance(grade_id, str) else None, 0)
           + score["completeness"] * C["completenessWeight"]
           - js_min(C["pendingMax"], pending * C["pendingEach"])
           - js_min(C["reviewMax"], review * C["reviewEach"])
           - house_reviews * C["houseReviewEach"]
           + (C["verifiedIncomeBonus"] if get(income, "status") == "verified" else 0))
    cap = C["caps"].get(r.get("decision")) if isinstance(r.get("decision"), str) else None
    pct = js_round(js_max(C["floor"], js_min(nullish(cap, 60), pct)))
    band = next((b for b in C["bands"] if pct >= b["min"]), None)
    return {
        "pct": pct, "band": band["id"], "label": band["label"],
        "basis": (f"Policy fit {js_str(fit)}/100 · grade {js_str(grade_id)} · {js_str(js_round(score['completeness'] * 100))}% real data · "
                  f"{js_str(pending)} item(s) missing · {js_str(review + house_reviews)} for the lender to confirm"),
        "calibrated": False,
    }
