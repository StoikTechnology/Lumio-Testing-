"""
SERVICEABILITY CALCULATOR (the only implementation — ported from the retired TypeScript engine/serviceability.ts).

Runs once per lender because each lender shades income differently, loads HEM
differently, assesses credit cards at a different % of limit, and adds its own
interest-rate buffer to the new loan.

    Gross income (shaded by lender policy)
  − Tax & Medicare                        → Net monthly income
  − Living expenses  max(declared, HEM × loading)
  − Rent / board
  − Existing commitments (cards at % of limit; debts being consolidated excluded)
  − New loan repayment at (customer rate + lender buffer)
  = Monthly surplus (UMI)                  → vs lender minimum
"""

from __future__ import annotations

import math
from typing import Any

from .benchmarks import NON_TAXABLE_INCOME, annual_tax, hem_monthly
from .finance import monthly_repayment, principal_from_payment
from .js import js_entries, js_max, js_min, js_or, js_round, js_str, locale_en_au, nullish, to_fixed, truthy

TYPE_LABEL = {
    "wage": "Base salary / wages", "overtime": "Overtime & allowances", "rental": "Rental income",
    "investment": "Investment income", "family": "Family benefits", "pension": "Pension / allowance",
    "child": "Child support", "super": "Super drawdown", "selfemployed": "Self-employed income", "other": "Other income",
}

DEFAULT_TERM = 60


def _commitment_for(li: dict, lender: dict) -> dict:
    s = lender["serviceability"]
    t = li.get("type")
    if t == "creditcard":
        base = js_max(li.get("limit"), li.get("balance"))
        return {"monthly": base * s["cardFactor"],
                "basis": f"{to_fixed(s['cardFactor'] * 100, 1)}% of ${locale_en_au(js_round(base))} limit"}
    if t == "bnpl":
        base = js_max(li.get("limit"), li.get("balance"))
        calc = base * 0.03
        if li.get("monthly") is not None and li["monthly"] > calc:
            return {"monthly": li["monthly"], "basis": "Declared repayment"}
        return {"monthly": calc, "basis": f"3% of ${locale_en_au(js_round(base))} limit"}
    if t == "homeloan":
        if truthy(li.get("monthly")):
            return {"monthly": li["monthly"], "basis": "Declared repayment"}
        est = monthly_repayment(li.get("balance"), js_or(li.get("rate"), 6.5) + 3, 300)
        return {"monthly": est, "basis": "Estimated P&I (rate + 3%, 25 yrs)"}
    if truthy(li.get("monthly")):
        return {"monthly": li["monthly"], "basis": "Declared repayment"}
    est = monthly_repayment(li.get("balance"), js_or(li.get("rate"), 12), 36)
    return {"monthly": est, "basis": "Estimated (balance over 36 mo)"}


def assess_serviceability(profile: dict, income: dict, lender: dict, customer_rate: Any,
                          amount_override: Any = None) -> dict:
    s = lender["serviceability"]
    shading = lender["income"]["shading"]
    loan, applicant, liabilities, expenses = profile["loan"], profile["applicant"], profile["liabilities"], profile["expenses"]
    term = js_or(loan.get("termMonths"), DEFAULT_TERM)
    amount = nullish(amount_override, loan.get("amount"))

    # ── Income, shaded by lender ────────────────────────────────────────────
    income_lines = []
    for typ, raw in js_entries(income["byType"]):
        if not (raw is not None and raw > 0):
            continue
        pct = nullish(shading.get(typ), 1)
        income_lines.append({"type": typ, "label": nullish(TYPE_LABEL.get(typ), typ), "raw": raw, "pct": pct,
                             "counted": raw * pct, "taxable": typ not in NON_TAXABLE_INCOME})
    gross_annual = _sum(ln["counted"] for ln in income_lines)
    taxable_annual = _sum(ln["counted"] for ln in income_lines if ln["taxable"])
    tax_annual = annual_tax(taxable_annual)
    net_annual = gross_annual - tax_annual
    gross_monthly = gross_annual / 12
    tax_monthly = tax_annual / 12
    net_monthly = net_annual / 12

    # ── Living expenses ─────────────────────────────────────────────────────
    hem = hem_monthly(applicant.get("isCouple"), applicant.get("dependants"), gross_annual) * s["hemLoading"]
    declared = expenses["declaredMonthly"]
    living_used = js_max(declared, hem)
    if declared >= hem:
        living_basis = "Declared (above HEM)"
    else:
        living_basis = "HEM benchmark" + (f" × {js_str(s['hemLoading'])}" if s["hemLoading"] != 1 else "") + " (declared lower)"
    rent = expenses["rentMonthly"]

    # ── Existing commitments ────────────────────────────────────────────────
    commitments = []
    for li in liabilities:
        if truthy(li.get("consolidate")):
            commitments.append({**li, "monthly": 0, "basis": "Paid out by this loan", "excluded": True})
        else:
            commitments.append({**li, **_commitment_for(li, lender), "excluded": False})
    commitments_monthly = _sum(c["monthly"] for c in commitments)

    # ── New loan ────────────────────────────────────────────────────────────
    priced = customer_rate is not None
    assessment_rate = customer_rate + s["bufferPct"] if priced else None
    balloon = amount * js_or(loan.get("balloonPct"), 0) / 100
    new_repay_actual = monthly_repayment(amount, customer_rate, term, balloon) if priced else 0
    new_repay_assessed = monthly_repayment(amount, assessment_rate, term, balloon) if priced else 0

    # ── Results ─────────────────────────────────────────────────────────────
    outgoings_ex_new = living_used + rent + commitments_monthly
    total_outgoings = outgoings_ex_new + new_repay_assessed
    surplus = net_monthly - total_outgoings
    nsr = net_monthly / total_outgoings if total_outgoings > 0 else None
    dsr = ((commitments_monthly + new_repay_actual) / gross_monthly) * 100 if gross_monthly > 0 else None
    total_debt: float = 0
    for li in liabilities:
        if truthy(li.get("consolidate")):
            continue
        total_debt = total_debt + (js_max(li.get("limit"), li.get("balance")) if li.get("type") == "creditcard" else li.get("balance"))
    total_debt = total_debt + amount
    dti = total_debt / gross_annual if gross_annual > 0 else None

    # Max loan that still meets BOTH the surplus and NSR minimums.
    max_loan = None
    if priced and net_monthly > 0:
        by_surplus = net_monthly - outgoings_ex_new - s["minSurplus"]
        by_nsr = net_monthly / s["minNsr"] - outgoings_ex_new
        pay_cap = js_min(by_surplus, by_nsr)
        max_loan = (math.floor(principal_from_payment(pay_cap, assessment_rate, term, js_or(loan.get("balloonPct"), 0)) / 100) * 100
                    if pay_cap > 0 else 0)

    return {
        "term": term, "termAssumed": not truthy(loan.get("termMonths")),
        "incomeLines": income_lines, "grossAnnual": gross_annual, "grossMonthly": gross_monthly, "taxableAnnual": taxable_annual,
        "taxAnnual": tax_annual, "taxMonthly": tax_monthly, "netMonthly": net_monthly,
        "hem": hem, "declaredLiving": declared, "livingUsed": living_used, "livingBasis": living_basis, "rent": rent,
        "commitments": commitments, "commitmentsMonthly": commitments_monthly,
        "customerRate": customer_rate, "assessmentRate": assessment_rate, "bufferPct": s["bufferPct"],
        "newRepayActual": new_repay_actual, "newRepayAssessed": new_repay_assessed,
        "totalOutgoings": total_outgoings, "surplus": surplus, "nsr": nsr, "dsr": dsr, "dti": dti, "totalDebt": total_debt,
        "maxLoan": max_loan,
        "thresholds": {"minSurplus": s["minSurplus"], "minNsr": s["minNsr"], "maxDsr": s["maxDsr"], "maxDti": s["maxDti"]},
    }


def _sum(xs: Any) -> float:
    s: float = 0
    for x in xs:
        s = s + x
    return s
