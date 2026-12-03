"""
RATE PREDICTOR — one rate per lender product, from everything we know
(the only implementation — ported from the retired TypeScript engine/pricing/ratePredictor.ts). Rules and weights: rate_policy.py.
"""

from __future__ import annotations

import re
from typing import Any

from .._compat import div, gt, prop_str
from ..finance import aud, monthly_repayment
from ..js import js_max, js_min, js_or, js_round, js_str, nullish, to_fixed, truthy
from .rate_policy import (
    CALIBRATION,
    CAPACITY,
    CONDUCT,
    CREDIT,
    DEBT,
    EMPLOYMENT,
    EVIDENCE,
    FACTORS,
    GRADES,
    LENDER_GRADE_MAP,
    OFFER,
    POSITION,
    RATE_POLICY_VERSION,
    SCORE_BANDED,
    SECURITY,
    STABILITY,
    STRUCTURE,
)

__all__ = ["score_applicant", "pricing_key", "calibration_for", "predict_rate", "describe_grade", "aud"]


def _clamp01(x: float) -> float:
    return js_max(0, js_min(1, x))


def _lerp(v: float, best: float, worst: float) -> float:  # 0 at best, 1 at worst
    return _clamp01(div(v - best, worst - best))


def _step(v: Any, table: list) -> Any:
    for row in table:
        if v is not None and v >= row[0]:
            return row[1]
    return table[-1][1]


def _step_up_to(v: Any, table: list) -> Any:
    for row in table:
        if v is not None and v <= row[0]:
            return row[1]
    return table[-1][1]


def _lookup(table: dict, key: Any) -> Any:
    return table.get(key) if isinstance(key, str) else None


# ── Scorecard ────────────────────────────────────────────────────────────────
def score_applicant(profile: dict, income: dict, svc_base: dict) -> dict:
    loan, ap, emp, bank, bureau = (
        profile["loan"], profile["applicant"], profile["employment"], profile["bank"], profile["bureau"],
    )
    f: list[dict] = []

    def add(fid: str, points: float, inp: str, missing: bool = False) -> None:
        f.append({
            "id": fid, "label": FACTORS[fid]["label"], "max": FACTORS[fid]["max"],
            "points": js_round(js_min(FACTORS[fid]["max"], points) * 10) / 10, "input": inp, "missing": missing,
        })

    # 1 Credit score
    if truthy(bureau.get("score")):
        add("credit", _lerp(CREDIT["best"] - bureau["score"], 0, CREDIT["best"] - CREDIT["worst"]) * FACTORS["credit"]["max"],
            f"Equifax {js_str(bureau['score'])}")
    else:
        add("credit", CREDIT["missingPoints"], "Not retrieved", True)

    # 2 Capacity: NSR with the new loan at the house reference rate
    term = js_or(loan.get("termMonths"), 60)
    ref_repay = monthly_repayment(loan.get("amount"), CAPACITY["referenceRate"], term, js_or(loan.get("balloon"), 0))
    has_income = gt(svc_base.get("grossAnnual"), 0)
    nsr = div(svc_base["netMonthly"], svc_base["totalOutgoings"] + ref_repay) if has_income else None
    if has_income:
        add("capacity", _lerp(CAPACITY["bestNsr"] - nsr, 0, CAPACITY["bestNsr"] - CAPACITY["worstNsr"]) * FACTORS["capacity"]["max"],
            f"NSR {to_fixed(nsr, 2)} at {js_str(CAPACITY['referenceRate'])}% reference")
    else:
        add("capacity", FACTORS["capacity"]["max"], "No income entered", True)

    # 3 Debt burden
    if has_income:
        dsr = div(svc_base["commitmentsMonthly"] + ref_repay, svc_base["grossMonthly"]) * 100
        dti = div(svc_base["totalDebt"], svc_base["grossAnnual"])
        add("debt", _lerp(dsr, DEBT["dsrBest"], DEBT["dsrWorst"]) * DEBT["dsrMax"] + _lerp(dti, DEBT["dtiBest"], DEBT["dtiWorst"]) * DEBT["dtiMax"],
            f"DSR {to_fixed(dsr, 0)}% · DTI {to_fixed(dti, 1)}×")
    else:
        add("debt", FACTORS["debt"]["max"], "No income entered", True)

    # 4 Employment
    tenure = emp.get("currentTenureMonths")
    type_pts = nullish(_lookup(EMPLOYMENT["type"], emp.get("primaryType")), 6)
    ten_pts = EMPLOYMENT["missingTenure"] if tenure is None else _step(tenure, EMPLOYMENT["tenure"])
    add("employment", type_pts + ten_pts,
        f"{js_str(nullish(emp.get('primaryType'), 'unknown'))} · {js_str(nullish(tenure, '?'))} months", tenure is None)

    # 5 Income evidence
    vp = income.get("variancePct")
    v = None if vp is None else abs(vp)
    status = income.get("status")
    if status == "unverified":
        ev = EVIDENCE["unverified"]
    elif status == "mismatch" or (v is not None and v > 10):
        ev = EVIDENCE["mismatch"]
    elif v is not None and v > 5:
        ev = EVIDENCE["minorVariance"]
    else:
        ev = EVIDENCE["verified"]
    ev_in = "Declared only" if status == "unverified" else (
        f"Payslips {prop_str(income, 'status')}{f' ({to_fixed(vp, 1)}%)' if v is not None else ''}")
    add("evidence", ev, ev_in, status == "unverified")

    # 6 Stability
    months_addr = ap.get("monthsAtAddress")
    house_pts = nullish(_lookup(STABILITY["housing"], ap.get("livingStatus")), 3)
    addr_pts = 1 if months_addr is None else _step(months_addr, STABILITY["address"])
    living = js_str(ap["livingLabel"]) if ap.get("livingLabel") is not None else prop_str(ap, "livingStatus")
    add("stability", house_pts + addr_pts, f"{living} · {js_str(nullish(months_addr, '?'))} months at address", months_addr is None)

    # 7 Security
    if truthy(loan.get("isAsset")):
        lvr = nullish(loan.get("lvr"), 1)
        private = loan.get("purchaseType") == "private"
        sec_pts = (nullish(_lookup(SECURITY["vehicle"], loan.get("vehicleCondition")), 2) + _step_up_to(lvr, SECURITY["lvr"])
                   + (SECURITY["privateSale"] if private else 0))
        sec_in = (f"{prop_str(loan, 'vehicleCondition')} {js_str(nullish(loan.get('noun'), 'vehicle'))} · LVR {js_str(js_round(lvr * 100))}%"
                  f"{' · private sale' if private else ''}")
    elif truthy(loan.get("secured")):
        sec_pts = SECURITY["securedPersonal"]
        sec_in = f"Secured by {prop_str(loan, 'securityAssetType')}"
    else:
        sec_pts = SECURITY["unsecured"]
        sec_in = "Unsecured"
    add("security", sec_pts, sec_in)

    # 8 Conduct
    connected = truthy(bank.get("connected"))
    c = CONDUCT["notConnected"] if not connected else nullish(_lookup(CONDUCT, bank.get("conduct")), CONDUCT["dishonours"])
    add("conduct", c, f"Statements · {prop_str(bank, 'conduct')}" if connected else "Statements not connected", not connected)

    # 9 Structure
    lti = div(loan.get("amount"), svc_base["grossAnnual"]) if has_income else 1
    add("structure", _step_up_to(lti, STRUCTURE["lti"]) + (STRUCTURE["longTermPoints"] if term > STRUCTURE["longTermMonths"] else 0),
        f"Loan {js_str(js_round(lti * 100))}% of income · {js_str(term)} months", not has_income)

    total = js_round(_sum(x["points"] for x in f) * 10) / 10
    grade = next((g for g in GRADES if total <= g["max"]), None)
    completeness = _sum(x["max"] for x in f if not x["missing"]) / 100

    def pick(table: list) -> Any:
        return next(row for row in table if total <= row[0])[1]

    return {
        "version": RATE_POLICY_VERSION,
        "factors": f, "total": total, "grade": grade, "completeness": completeness,
        "lenderGrades": {"liberty": pick(LENDER_GRADE_MAP["liberty"]), "pepper": pick(LENDER_GRADE_MAP["pepper"])},
    }


def _sum(xs: Any) -> float:
    s: float = 0
    for x in xs:
        s = s + x
    return s


# ── Calibration from recorded actual quotes ──────────────────────────────────
_SCENARIO_SEG = re.compile(r"scenario|unassigned|unconfirmed", re.IGNORECASE)
_DOLLAR_TAIL = re.compile(r"\s*\$.*\Z")


def pricing_key(lender: Any, product: Any) -> str:
    segs = [seg for seg in js_str(product).split(" / ") if not _SCENARIO_SEG.search(seg)]
    joined = _DOLLAR_TAIL.sub("", " / ".join(segs), count=1)
    return f"{js_str(lender)}|{joined.strip()}"


def calibration_for(key: str, quote_log: list | None = None) -> dict:
    q = [x for x in (quote_log or []) if x.get("key") == key][-CALIBRATION["window"]:]
    if not q:
        return {"n": 0, "offset": 0, "mae": None, "bias": None, "applied": False}
    errs = [x["actual"] - x["predicted"] for x in q]
    bias = _sum(errs) / len(errs)
    mae = _sum(abs(e) for e in errs) / len(errs)
    applied = len(q) >= CALIBRATION["minQuotes"]
    return {"n": len(q), "offset": bias if applied else 0, "mae": mae, "bias": bias, "applied": applied,
            "review": applied and mae > CALIBRATION["reviewMae"]}


# ── Single-rate prediction inside a lender's published band ──────────────────
def predict_rate(lender: Any = None, product: Any = None, band: Any = None, score: dict | None = None,
                 quote_log: list | None = None, proxy: bool = False) -> dict | None:
    if not truthy(band):
        return None
    lo, hi = band[0], band[1]
    W = hi - lo
    lender_s = lender if isinstance(lender, str) else js_str(lender)
    score_banded = any(r.search(lender_s) for r in SCORE_BANDED)

    # Risk points used for positioning (exclude bureau score if it already chose the band)
    used = [x for x in score["factors"] if not (score_banded and x["id"] == "credit")]
    scale = div(100, _sum(x["max"] for x in used))
    P = _sum(x["points"] for x in used) * scale
    span = POSITION["ceilingAt"] - POSITION["floorAt"]
    position = _clamp01((P - POSITION["floorAt"]) / span)

    key = pricing_key(lender, product)
    cal = calibration_for(key, quote_log)
    raw = lo + W * position + cal["offset"]
    rate = js_round(js_min(hi, js_max(lo, raw)) / OFFER["roundTo"]) * OFFER["roundTo"]

    # Build-up: each factor's share of the move from the floor (proportional when clamped)
    unclamped = ((P - POSITION["floorAt"]) / span) * W
    actual_move = W * position
    k = actual_move / unclamped if unclamped > 0 else 0
    if W == 0:
        floor_label = "Published rate for predicted lender grade" if proxy else "Single published rate"
    else:
        floor_label = "Lender band floor"
    contributions = [
        {"id": "floor", "label": floor_label, "pct": lo},
        {"id": "allowance", "label": f"Risk allowance (first {POSITION['floorAt']} pts free)",
         "pct": -(POSITION["floorAt"] / span) * W * k},
        *[{"id": x["id"], "label": x["label"], "pct": (x["points"] * scale / span) * W * k, "points": x["points"]} for x in used],
        *([{"id": "calibration", "label": f"Calibration ({cal['n']} actual quotes)", "pct": rate - (lo + actual_move)}]
          if truthy(cal["offset"]) else []),
    ]

    # Confidence
    if cal["applied"]:
        expected_error = cal["mae"]
    else:
        expected_error = js_max(0.05, W * (0.15 + 0.35 * (1 - score["completeness"]))) + (OFFER["proxyPenalty"] if proxy else 0)
    conf = next((c for c in OFFER["confidence"] if expected_error <= c["max"]), None)

    flags = [
        *([f"Rate above {js_str(OFFER['responsibleLendingFlagAbove'])}% — responsible-lending \"not unsuitable\" review"]
          if rate > OFFER["responsibleLendingFlagAbove"] else []),
        *(["Grade E — refer to Head of Credit, no automated rate"] if score["grade"]["id"] == "E" else []),
        *([f"Calibration MAE {to_fixed(cal['mae'], 2)}% above tolerance — pricing review"] if cal.get("review") else []),
    ]
    cal_txt = ""
    if truthy(cal["offset"]):
        cal_txt = f" · calibration {'+' if cal['offset'] > 0 else ''}{to_fixed(cal['offset'], 2)}%"
    explain = (f"Band {to_fixed(lo, 2)}–{to_fixed(hi, 2)}% · risk {to_fixed(P, 0)}/100"
               f"{' (ex-bureau; band set by score)' if score_banded else ''} → {to_fixed(position * 100, 0)}% into band"
               f"{cal_txt} → {to_fixed(rate, 2)}%")

    return {
        "rate": float(to_fixed(rate, 2)), "band": band, "width": W, "position": position, "scoreBanded": score_banded, "key": key,
        "contributions": contributions, "calibration": cal, "expectedError": expected_error, "confidence": conf, "proxy": proxy,
        "flags": flags,
        "explain": explain,
    }


def describe_grade(s: dict) -> str:
    return (f"Grade {js_str(s['grade']['id'])} ({js_str(s['grade']['label'])}) · {js_str(s['total'])}/100 risk points · "
            f"{js_str(js_round(s['completeness'] * 100))}% of scorecard on real data")
