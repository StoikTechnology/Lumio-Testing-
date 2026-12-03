"""Debt consolidation for personal loans (purpose "Debt consolidation").

The customer picks which personal loans, credit cards and buy now pay later accounts the new loan pays out.
Anika's calculation (shown on the Liabilities step) comes from here, and the journey's rules
(app/validation/requirements.py) use the same numbers:

  payout   = the current balances of the debts being consolidated
  surplus  = loan amount − payout, when the loan is larger: the customer says what the rest is for, or lowers the loan
  shortfall= payout − loan amount, when the loan is smaller: the loan amount is raised to the payout
             (rounded up to a whole dollar), so every chosen debt is paid out in full
  Less than a dollar over the payout is not a surplus (the loan is set in whole dollars).

Payout figures are the customer's own balances; the lender confirms exact payout amounts before settlement.
"""

from __future__ import annotations

import math
from typing import Any

from app.engine.applicant_profile import _collect_liabilities

CONSOLIDATABLE = ("personalloan", "creditcard", "bnpl")

# What the rest of the loan is for, when it's more than the debts being paid out.
SURPLUS_USES = {
    "renovation": "Home improvements",
    "vehicle": "A vehicle",
    "travel": "Holiday and travel",
    "medical": "Medical or dental costs",
    "education": "Education",
    "emergency": "A savings buffer for emergencies",
    "other": "Something else",
}
LOWER_LOAN = "lower"  # the customer chose to borrow only what the payout needs


def _num(v: Any) -> float:
    try:
        n = float(v)
    except (TypeError, ValueError):
        return 0.0
    return n if math.isfinite(n) and n > 0 else 0.0


def applies(state: dict[str, Any] | None) -> bool:
    """Personal loan for debt consolidation (not business, not an asset loan)."""
    s = state or {}
    return s.get("loanType") == "personal" and s.get("purpose") == "debt" and s.get("loanUse") != "business"


def whole_dollars(n: float) -> int:
    return int(math.ceil(round(n, 2))) if n > 0 else 0


def summary(state: dict[str, Any] | None) -> dict[str, Any] | None:
    """Anika's consolidation calculation, or None when the loan isn't for debt consolidation."""
    if not applies(state):
        return None
    s = state or {}
    debts = [li for li in _collect_liabilities(s) if li.get("type") in CONSOLIDATABLE and li.get("source") != "hecs"
             and li.get("label") != "HECS-HELP debt"]
    chosen = [li for li in debts if li.get("consolidate")]
    payout = round(sum(_num(li.get("balance")) for li in chosen), 2)
    monthly_freed = round(sum(_num(li.get("monthly")) for li in chosen), 2)
    loan = _num(s.get("loanAmount"))
    surplus = round(loan - payout, 2) if chosen and loan - payout >= 1 else 0.0
    shortfall = round(payout - loan, 2) if chosen and payout > loan else 0.0
    use = s.get("consolidationSurplusUse")
    use = use if use in SURPLUS_USES or use == LOWER_LOAN else None
    return {
        "debts": [
            {"type": li["type"], "label": li.get("label"), "lender": li.get("lender"), "balance": _num(li.get("balance")),
             "monthly": _num(li.get("monthly")), "consolidate": bool(li.get("consolidate"))}
            for li in debts
        ],
        "count": len(chosen),
        "payout": payout,
        "monthlyFreed": monthly_freed,
        "loanAmount": loan,
        "surplus": surplus,
        "shortfall": shortfall,
        # The loan amount that pays out exactly the chosen debts: the journey sets it when the debts are more
        # than the loan, or when the customer chooses to borrow only what they're consolidating.
        "requiredLoanAmount": whole_dollars(payout) if chosen else None,
        "surplusUse": use,
        "needsSurplusUse": surplus > 0 and use is None,
    }
