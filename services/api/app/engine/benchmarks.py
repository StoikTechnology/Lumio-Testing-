"""Tax and living-expense benchmarks (the only implementation — ported from the retired TypeScript engine/config/benchmarks.ts). Update each July."""

from __future__ import annotations

import math

from .js import js_round
from .reference import ASSESSMENT

TAX_YEAR = "FY2026-27"
INF = math.inf

TAX_BRACKETS = [
    {"from": 0, "to": 18200, "rate": 0, "base": 0},
    {"from": 18200, "to": 45000, "rate": 0.15, "base": 0},
    {"from": 45000, "to": 135000, "rate": 0.30, "base": 4020},
    {"from": 135000, "to": 190000, "rate": 0.37, "base": 31020},
    {"from": 190000, "to": INF, "rate": 0.45, "base": 51370},
]

MEDICARE_LEVY = 0.02
MEDICARE_LOW_INCOME_THRESHOLD = 27222


def _lito(taxable: float) -> float:
    if taxable <= 37500:
        return 700
    if taxable <= 45000:
        return max(0, 700 - (taxable - 37500) * 0.05)
    if taxable <= 66667:
        return max(0, 325 - (taxable - 45000) * 0.015)
    return 0


def annual_tax(taxable: float) -> float:
    """Annual income tax + Medicare levy on a taxable income."""
    if taxable <= 0:
        return 0
    b = next((br for br in TAX_BRACKETS if br["from"] < taxable <= br["to"]), TAX_BRACKETS[0])
    income_tax = max(0, b["base"] + (taxable - b["from"]) * b["rate"] - _lito(taxable))
    medicare = taxable * MEDICARE_LEVY if taxable > MEDICARE_LOW_INCOME_THRESHOLD else 0
    return js_round(income_tax + medicare)


NON_TAXABLE_INCOME = frozenset({"family", "child"})

# Illustrative HEM (monthly, excludes rent/mortgage) — swap for the licensed table.
HEM_BASE = {"single": 2150, "couple": 3150}
HEM_PER_DEPENDANT = 560
HEM_INCOME_BANDS = [
    {"upTo": 60000, "loading": 1.00},
    {"upTo": 100000, "loading": 1.08},
    {"upTo": 150000, "loading": 1.16},
    {"upTo": 250000, "loading": 1.26},
    {"upTo": INF, "loading": 1.38},
]


def hem_monthly(is_couple: bool, dependants: float, gross_annual: float) -> float:
    base = HEM_BASE["couple"] if is_couple else HEM_BASE["single"]
    band = next((b for b in HEM_INCOME_BANDS if gross_annual <= b["upTo"]), HEM_INCOME_BANDS[0])
    return js_round((base + HEM_PER_DEPENDANT * min(dependants, 6)) * band["loading"])


PERIODS = {"weekly": 52, "fortnightly": 26, "monthly": 12, "annually": 1, "quarterly": 4}

# ASIC comparison-rate benchmark loans (contracts/reference-data/assessment.json).
COMPARISON_BENCHMARK: dict[str, dict[str, int]] = ASSESSMENT["comparisonBenchmark"]
