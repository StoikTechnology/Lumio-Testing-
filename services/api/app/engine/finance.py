"""Pure finance maths shared by the engines (the only implementation — ported from the retired TypeScript engine/finance.ts)."""

from __future__ import annotations

import math
from typing import Any

from .js import is_finite, js_round, locale_en_au, parse_float, truthy


def num(v: Any) -> float:
    """Parse "$12,345.60", "12k", 12345 -> number (0 when blank/invalid)."""
    if v is None or v == "":
        return 0
    if isinstance(v, bool):
        v = "true" if v else "false"
    if isinstance(v, (int, float)):
        return v if math.isfinite(v) else 0
    s = str(v).strip().lower()
    for ch in "$, \t\n\r\f\v":
        s = s.replace(ch, "")
    k = s.endswith("k")
    n = parse_float(s[:-1] if k else s)
    if not is_finite(n):
        return 0
    return n * 1000 if k else n


def monthly_repayment(principal: float, annual_rate_pct: float, months: float, balloon: float = 0) -> float:
    """Monthly P&I repayment with optional balloon (residual) at end of term."""
    if not truthy(principal) or not truthy(months):
        return 0
    r = annual_rate_pct / 100 / 12
    if r == 0:
        return (principal - balloon) / months
    pv_balloon = balloon / math.pow(1 + r, months)
    return ((principal - pv_balloon) * r) / (1 - math.pow(1 + r, -months))


def principal_from_payment(payment: float, annual_rate_pct: float, months: float, balloon_pct: float = 0) -> float:
    """Loan principal a given monthly payment can support."""
    if payment <= 0 or not truthy(months):
        return 0
    r = annual_rate_pct / 100 / 12
    annuity = months if r == 0 else (1 - math.pow(1 + r, -months)) / r
    v = 1 if r == 0 else math.pow(1 + r, -months)
    return (payment * annuity) / (1 - (balloon_pct / 100) * v)


def comparison_rate(annual_rate_pct: float, benchmark: dict, est_fee: float = 0, monthly_fee: float = 0) -> float:
    """Comparison rate (ASIC method), solved by bisection."""
    amount, months = benchmark["amount"], benchmark["months"]
    pay = monthly_repayment(amount, annual_rate_pct, months) + monthly_fee
    target = amount - est_fee

    def pv(rate_pct: float) -> float:
        r = rate_pct / 100 / 12
        return pay * months if r == 0 else pay * (1 - math.pow(1 + r, -months)) / r

    lo, hi = 0.0, 60.0
    for _ in range(80):
        mid = (lo + hi) / 2
        if pv(mid) > target:
            lo = mid
        else:
            hi = mid
    return js_round(((lo + hi) / 2) * 100) / 100


def round_dp(n: float, dp: int = 0) -> float:
    f = math.pow(10, dp)
    return js_round(n * f) / f


def aud(n: Any) -> str:
    """(n < 0 ? '−$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-AU')"""
    if n is None:
        n = 0
    if isinstance(n, float) and math.isnan(n):
        return "$NaN"
    return ("−$" if n < 0 else "$") + locale_en_au(js_round(abs(n)))
