"""
INCOME VERIFICATION (the only implementation — ported from the retired TypeScript engine/incomeVerification.ts).

Cross-checks what the customer DECLARED against what was EXTRACTED from their
payslips, and decides which income figure the serviceability calculator uses:
assess on the LOWER of declared and verified, and split verified pay into base
vs variable so each lender can shade overtime/allowances by its own policy.
"""

from __future__ import annotations

import math
import re
from datetime import datetime
from typing import Any

from ._compat import div
from .benchmarks import PERIODS
from .dates import as_date, diff_ms, get_month, js_date, ms
from .js import js_max, js_min, js_or, js_round, js_sorted, js_str, js_values, locale_en_au, nullish, to_fixed, truthy

DAY = 86400000
PERIOD_DAYS = {"weekly": 7, "fortnightly": 14, "monthly": 30.4}

_STOP = re.compile(r"\b(pty|ltd|limited|the|group|holdings|australia|aust|co|inc|trust|trading as|t/as)\b", re.ASCII)
_NON_ALNUM = re.compile(r"[^a-z0-9 ]")


def _tokens(s: Any) -> list[str]:
    s = js_or(s, "")
    s = s if isinstance(s, str) else js_str(s)
    s = _STOP.sub(" ", s.lower())
    s = _NON_ALNUM.sub(" ", s)
    return [t for t in re.split(r"\s+", s) if len(t) > 1]


def name_similarity(a: Any, b: Any) -> float | None:
    A, B = set(_tokens(a)), set(_tokens(b))
    if not A or not B:
        return None
    hit = sum(1 for t in A if t in B)
    return hit / min(len(A), len(B))


def _fy_start(d: datetime) -> datetime:
    return js_date(d.year if get_month(d) >= 6 else d.year - 1, 6, 1)


def _with_dates(p: dict) -> dict:
    """Payslip dates may arrive as strings (wire format) — the JS sees Dates."""
    f = p.get("fields")
    if not isinstance(f, dict):
        return p
    f = dict(f)
    for k in ("periodStart", "periodEnd", "payDate"):
        if k in f:
            f[k] = as_date(f[k])
    return {**p, "fields": f}


def _sum(xs: Any) -> float:
    s: float = 0
    for x in xs:
        s = s + x
    return s


def verify_income(profile: dict, now: datetime | None = None) -> dict:
    if now is None:
        now = datetime.now()
    income, employment, applicant, documents = profile["income"], profile["employment"], profile["applicant"], profile["documents"]
    slips = [_with_dates(p) for p in documents["payslips"]]
    slips = [p for p in slips if isinstance(p.get("fields"), dict) and truthy(p["fields"].get("grossThisPeriod"))]

    def pay_ms(p: dict) -> float:
        d = p["fields"].get("payDate")
        return ms(d) if isinstance(d, datetime) else 0

    slips = js_sorted(slips, lambda a, b: pay_ms(b) - pay_ms(a))

    declared_wage = _sum(e["annual"] for e in income["entries"] if e.get("type") == "wage")
    other_declared = [e for e in income["entries"] if e.get("type") != "wage"]
    by_type: dict[str, Any] = {}
    for e in other_declared:
        by_type[e["type"]] = js_or(by_type.get(e["type"]), 0) + e["annual"]

    checks: list[dict] = []

    def add(cid: str, label: str, status: str, detail: str) -> None:
        checks.append({"id": cid, "label": label, "status": status, "detail": detail})

    # ── No payslips yet → assess on declared figures, flag as unverified ────
    if not slips:
        pending = len(documents["payslipsPending"])
        add("payslips", "Payslips provided", "pending",
            f"{pending} payslip(s) awaiting review" if pending else "No payslips uploaded yet — assessed on declared income")
        if truthy(declared_wage):
            by_type["wage"] = declared_wage
        return {
            "status": "unverified",
            "declaredWage": declared_wage, "declaredAnnual": income.get("declaredAnnual"),
            "payslipAnnual": None, "ytdAnnual": None, "verifiedAnnual": None,
            "assessedAnnual": income.get("declaredAnnual"), "byType": by_type,
            "variancePct": None, "checks": checks, "count": 0, "latest": None, "daysSinceLatest": None,
            "basisNote": "Declared (unverified)",
        }

    # ── Annualise payslips ──────────────────────────────────────────────────
    latest = slips[0]
    lf = latest["fields"]
    freq = js_or(lf.get("frequency"), "fortnightly")
    periods = nullish(PERIODS.get(freq) if isinstance(freq, str) else None, 26)

    def avg(k: str) -> float:
        return _sum(nullish(p["fields"].get(k), 0) for p in slips) / len(slips)

    payslip_annual = avg("grossThisPeriod") * periods
    base_annual = js_or(avg("baseThisPeriod") * periods, payslip_annual)
    variable_annual = js_max(0, payslip_annual - base_annual)

    ytd_annual = None
    ytd_days = None
    ref = js_or(lf.get("periodEnd"), lf.get("payDate"))
    if truthy(lf.get("ytdGross")) and truthy(ref):
        ytd_days = js_round(diff_ms(ref, _fy_start(ref)) / DAY) + 1
        if ytd_days >= 28:
            ytd_annual = lf["ytdGross"] / ytd_days * 365

    # YTD materially below the current pay rate → use YTD. Otherwise use the current rate.
    ytd_low = truthy(ytd_annual) and ytd_annual < payslip_annual * 0.9
    verified_annual = ytd_annual if ytd_low else payslip_annual
    n = len(slips)
    payslip_basis = f"{n} × {js_str(freq)} payslip{'s' if n > 1 else ''}" + (
        f" · YTD run-rate ${locale_en_au(js_round(ytd_annual))}" if truthy(ytd_annual) else "")

    variance_pct = div(declared_wage - verified_annual, verified_annual) * 100 if truthy(declared_wage) else None
    assessed_wage = js_min(declared_wage, verified_annual) if truthy(declared_wage) else verified_annual
    base_share = js_min(1, div(base_annual, payslip_annual)) if truthy(payslip_annual) else 1
    by_type["wage"] = assessed_wage * base_share
    if assessed_wage * (1 - base_share) > 1:
        by_type["overtime"] = assessed_wage * (1 - base_share)

    # ── Checks ──────────────────────────────────────────────────────────────
    add("payslips", "Payslips provided", "pass" if n >= 2 else "warn",
        f"{n} extracted{' — most lenders require 2 consecutive' if n < 2 else ''}")

    pay_date = lf.get("payDate")
    days_since_latest = math.floor(diff_ms(now, pay_date) / DAY) if truthy(pay_date) else None
    if days_since_latest is None:
        rec = "warn"
    elif days_since_latest <= 45:
        rec = "pass"
    elif days_since_latest <= 60:
        rec = "warn"
    else:
        rec = "fail"
    add("recency", "Latest payslip recency", rec,
        "Pay date not found" if days_since_latest is None else f"Paid {days_since_latest} days ago")

    if n >= 2 and truthy(slips[1]["fields"].get("payDate")) and truthy(pay_date):
        gap = js_round(diff_ms(pay_date, slips[1]["fields"]["payDate"]) / DAY)
        expected = nullish(PERIOD_DAYS.get(freq) if isinstance(freq, str) else None, 14)
        add("consecutive", "Consecutive pay periods", "pass" if abs(gap - expected) <= 4 else "warn",
            f"{js_str(gap)} days between pay dates (expected ~{js_str(js_round(expected))})")

    if truthy(declared_wage):
        v = abs(variance_pct)
        add("variance", "Declared vs verified income",
            "pass" if v <= 5 else "warn" if v <= 10 else "fail",
            f"Declared ${locale_en_au(js_round(declared_wage))} vs verified ${locale_en_au(js_round(verified_annual))} "
            f"({'+' if variance_pct > 0 else ''}{to_fixed(variance_pct, 1)}%)")
    else:
        add("variance", "Declared vs verified income", "warn", "No wage income declared on Income screen — payslip figure used")

    if truthy(ytd_annual):
        gap = (ytd_annual - payslip_annual) / payslip_annual * 100
        add("ytd", "YTD consistency", "pass" if abs(gap) <= 10 else "warn",
            f"YTD run-rate {'+' if gap > 0 else ''}{to_fixed(gap, 1)}% vs current pay ({js_str(ytd_days)} days into FY)")

    emp_sim = name_similarity(employment.get("employer"), lf.get("employer"))
    add("employer", "Employer matches profile",
        "warn" if emp_sim is None else "pass" if emp_sim >= 0.5 else "fail",
        f"Payslip: {js_str(js_or(lf.get('employer'), 'not found'))} · Profile: {js_str(js_or(employment.get('employer'), 'not entered'))}"
        if emp_sim is None
        else f"Payslip \"{js_str(lf.get('employer'))}\" vs profile \"{js_str(employment.get('employer'))}\"")

    if truthy(applicant.get("lastName")) and truthy(lf.get("employeeName")):
        ok = applicant["lastName"].lower() in lf["employeeName"].lower()
        add("name", "Payslip name matches applicant", "pass" if ok else "fail", f"Payslip: {lf['employeeName']}")

    if truthy(lf.get("employmentBasis")) and truthy(employment.get("primaryType")):
        basis = lf["employmentBasis"].replace("permanent", "full-time", 1)
        ok = basis == employment["primaryType"] or (basis == "full-time" and employment["primaryType"] == "full-time")
        add("basis", "Employment basis matches", "pass" if ok else "warn",
            f"Payslip says {lf['employmentBasis']}; declared {employment['primaryType']}")

    if variable_annual > 1:
        add("variable", "Variable pay identified", "info",
            f"${locale_en_au(js_round(variable_annual))} p.a. overtime/allowances — shaded per lender policy")

    integrity = [w for s in slips for w in (js_or(s.get("warnings"), []))]
    add("integrity", "Document integrity", "warn" if integrity else "pass",
        "; ".join(js_str(w) for w in integrity) if integrity else "Figures reconcile (gross − tax ≈ net)")

    fail_count = len([c for c in checks if c["status"] == "fail"])
    warn_count = len([c for c in checks if c["status"] == "warn"])
    status = "mismatch" if fail_count else "variance" if warn_count else "verified"
    assessed_annual = _sum(js_values(by_type))

    if truthy(declared_wage) and declared_wage > verified_annual:
        basis_note = "Verified (lower than declared)"
    elif truthy(declared_wage):
        basis_note = "Declared (supported by payslips)"
    else:
        basis_note = "Verified from payslips"

    return {
        "status": status,
        "declaredWage": declared_wage, "declaredAnnual": income.get("declaredAnnual"),
        "payslipAnnual": payslip_annual, "ytdAnnual": ytd_annual, "verifiedAnnual": verified_annual,
        "baseAnnual": base_annual, "variableAnnual": variable_annual,
        "assessedAnnual": assessed_annual, "byType": by_type, "variancePct": variance_pct,
        "checks": checks, "count": n, "latest": latest, "daysSinceLatest": days_since_latest,
        "payslipBasis": payslip_basis,
        "basisNote": basis_note,
    }
