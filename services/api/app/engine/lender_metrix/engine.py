"""
Lender Metrix policy engine — the only implementation (faithful port of the retired browser engine/lenderMetrix/engine.js).

The JS builds `LenderMetrix.match` in layers: an initial IIFE (v1.0.0) and then a series of
`(function (M) { const prior = M.match; M.match = (a) => ...prior(a)... })(globalThis.LenderMetrix)`
patches. Each patch is ported here as its own function calling the previous layer, in the same
order, so check insertion order, sorting and mutation sequence are identical:

    _match_v1        v1.0.0  Firstmac + Wisr
    _match_v1_1      v1.1.0  Liberty + Latitude
    _match_v1_2      v1.2.0  NOW Finance
    _match_pepper            Pepper Money (consumer + commercial screen)
    _match_alex1             Alex Bank (pricing excerpt)
    _match_alex2             Alex Bank (full policy sections, `apply`)
    _match_bfs               Branded Financial Services
    _match_p5                Pepper consumer rate card
    _match_p7                Pepper commercial / finance-lease rate cards
    _match_v2_1      v2.1.0  documentation, fee ledger, recommend + ranking sort
    _match_v2_2      v2.2.0  rate predictions + re-rank
    _match_v2_3      v2.3.0  other upfront fees financed + re-rank   (== match)

DO NOT "fix" policy logic here: the JS file is vendored. See PORTING.md.
"""

from __future__ import annotations

import math
import re
from types import SimpleNamespace
from typing import Any

from app.engine.js import (
    INF,
    NaN,
    is_finite,
    js_keys,
    js_round,
    js_sorted,
    js_str,
    nullish,
    num_or_nan,
    plus,
    to_fixed,
    to_number,
    truthy,
)

# ════════════════════════════════════════════════════════════════════════════
# Layer v1.0.0 — initial IIFE (Firstmac + Wisr)
# ════════════════════════════════════════════════════════════════════════════
SOURCES: dict[str, dict] = {
    "F1": {"file": "document (1).pdf", "page": 1, "date": "2026-09-10", "title": "Firstmac rate bulletin"},
    "F2": {"file": "document (2).pdf", "page": 1, "date": None, "title": "Firstmac product matrix"},
    "F3": {"file": "document (3).pdf", "page": 1, "date": "2023-03-30", "title": "Firstmac consumer credit guidelines"},
    "F4": {"file": "document (4).pdf", "page": 1, "date": "2026-06-05", "title": "Firstmac points of difference"},
    "F5": {"file": "document (5).pdf", "page": 1, "date": "2026-07-03", "title": "Firstmac private sale"},
    "F6": {"file": "document (6).pdf", "page": 1, "date": None, "title": "Firstmac variable loans"},
    "F7": {"file": "document.pdf", "page": 1, "date": "2026-08-31", "title": "Firstmac excluded postcodes; visually transcribed scan"},
    "W": {"file": "BID Product & Services Partner Portal (2).pdf", "date": "2026-09-22", "title": "Wisr BID partner pack"},
    "WT1": {"file": "Wisr TMD Personal Loan May 2025.pdf", "page": 3, "date": "2025-05-15", "title": "Wisr personal TMD"},
    "WT2": {"file": "Wisr TMD SVL.pdf", "page": 3, "date": "2025-05-15", "title": "Wisr vehicle TMD"},
}
POSTCODES: dict[str, str] = {
    "NT": "0822,0840-0841,0845-0847,0850-0854,0860-0862,0872,0880,0885-0886",
    "NSW": "2831-2832,2834-2836,2838-2840,2878-2880,2898-2899",
    "QLD": "4025,4183-4184,4454,4465,4467-4468,4470-4472,4474-4475,4477-4482,4486,4488-4493,4581,4707,4721-4722,4724-4728,4730-4733,4735-4736,4801,4803,4819,4821-4825,4828-4830,4849,4874-4876,4890-4892,4895",
    "SA": "5223,5330,5340-5341,5422,5431,5433-5434,5440,5607,5650-5655,5660-5661,5670-5671,5680,5690,5701,5713,5715,5717,5719-5720,5722-5725,5730-5734",
    "WA": "6161,6337,6346,6348,6355-6356,6359,6429,6431,6433-6438,6440,6442-6445,6447,6452,6531-6532,6537,6612,6630,6635,6638-6640,6642,6646,6701,6705,6707,6710-6713,6716,6718,6725-6726,6728,6731,6733,6740,6743,6751,6753-6754,6758,6760-6762,6765,6770,6798-6799",
    "TAS": "7151,7255-7257",
}
FM_RATES: list[list] = [
    ["green", 8.84, 6.84, 8.69, 6.69],
    ["new", 9.14, 7.14, 8.84, 6.84],
    ["2023-2026", 9.64, 7.64, 9.34, 7.34],
    ["2021-2022", 9.84, 7.84, 9.49, 7.49],
    ["2019-2020", 10.34, 8.34, 10.49, 8.49],
    ["2014-2018", 15.04, 13.04, 14.89, 12.89],
]
PL_BANDS: list[dict] = [
    {"min": 835, "max": 65_000, "securedMax": 100_000, "rate": [7.59, 11.29], "cr": [8.5, 12.23], "securedRate": [7.44, 9.99], "securedCR": [9.05, 11.6]},
    {"min": 730, "max": 65_000, "securedMax": 100_000, "rate": [10.74, 14.04], "cr": [11.68, 15.01], "securedRate": [9.49, 12.79], "securedCR": [11.1, 14.4]},
    {"min": 640, "max": 65_000, "securedMax": 65_000, "rate": [12.64, 15.99], "cr": [13.59, 16.98], "securedRate": [11.39, 14.74], "securedCR": [13.0, 16.36]},
    {"min": 540, "max": 45_000, "securedMax": 45_000, "rate": [14.94, 19.34], "cr": [15.92, 20.36], "securedRate": [13.69, 18.09], "securedCR": [15.3, 19.71]},
    {"min": 450, "max": 30_000, "securedMax": 30_000, "rate": [22.14, 24.59], "cr": [23.19, 25.66], "securedRate": [20.89, 23.34], "securedCR": [22.53, 24.99]},
]
SV_RATES: dict[str, list[dict]] = {
    "owner": [
        {"min": 450, "r": [8.44, 9.09, 9.44, 10.09], "cr": 9.92},
        {"min": 350, "r": [11.64, 12.29, 12.64, 13.29], "cr": 13.12},
    ],
    "rent": [
        {"min": 835, "r": [9.24, 9.64, 9.99, 10.59], "cr": 10.72},
        {"min": 730, "r": [9.24, 9.74, 9.99, 10.74], "cr": 10.72},
        {"min": 640, "r": [10.24, 10.74, 10.99, 11.49], "cr": 11.72},
        {"min": 540, "r": [10.29, 10.89, 11.14, 11.74], "cr": 11.77},
        {"min": 450, "r": [11.69, 12.14, 12.44, 13.19], "cr": 13.17},
        {"min": 350, "r": [16.19, 16.64, 17.19, 17.94], "cr": 17.68},
    ],
    "other": [
        {"min": 835, "r": [9.69, 10.19, 10.44, 11.19], "cr": 11.17},
        {"min": 730, "r": [9.69, 10.29, 10.59, 11.19], "cr": 11.17},
        {"min": 640, "r": [10.79, 11.54, 11.59, 12.29], "cr": 12.27},
        {"min": 540, "r": [11.04, 11.54, 11.59, 12.29], "cr": 12.52},
        {"min": 450, "r": [13.69, 13.94, 14.69, 15.44], "cr": 15.17},
        {"min": 350, "r": [19.19, 19.44, 20.19, 20.94], "cr": 20.68},
    ],
}

_UNDEF = object()  # JS `undefined` where it must be told apart from null


def _num_parts(x: str) -> list:
    # x.split("-").map(Number)
    return [to_number(p) for p in x.split("-")]


def excluded(postcode: Any) -> bool:
    """Object.values(POSTCODES).some(s => s.split(',').some(x => +postcode >= a && +postcode <= (b ?? a)))."""
    p = num_or_nan(postcode)  # +undefined -> NaN (+null -> 0 is outside every range either way)
    for s in POSTCODES.values():
        for x in s.split(","):
            parts = _num_parts(x)
            lo = parts[0]
            hi = parts[1] if len(parts) > 1 else lo
            if p >= lo and p <= hi:
                return True
    return False


def pmt(principal: Any, rate: Any, months: Any) -> float:
    r = rate / 1200
    return principal / months if r == 0 else (principal * r) / (1 - math.pow(1 + r, -months))


def _n0(x: Any) -> Any:
    """`null` in JS number addition counts as 0."""
    return 0 if x is None else x


def costs(a: dict, rate: Any, fees: dict) -> dict:
    upfront = _n0(fees.get("establishment")) + _n0(fees.get("ppsr")) + _n0(fees.get("inspection")) + _n0(fees.get("privateSale")) + a["brokerFee"]
    ff = truthy(a.get("financeFees"))
    principal = a["amount"] + (upfront if ff else 0)
    repayment = pmt(principal, rate, a["months"])
    monthly_fee = _n0(fees.get("monthly"))
    return {
        "principal": principal,
        "upfront": upfront,
        "monthly": repayment + monthly_fee,
        "totalPayments": (repayment + monthly_fee) * a["months"] + (0 if ff else upfront),
        "interest": repayment * a["months"] - principal,
        "totalCost": (repayment + monthly_fee) * a["months"] + (0 if ff else upfront) - a["amount"],
        "stressMonthly": pmt(principal, rate + 3, a["months"]) + monthly_fee,
    }


_REQUIRED = [
    "amount", "months", "age", "grossIncome", "netMonthly", "expenses", "commitments", "assetAge", "assetValue", "score",
    "illion", "wisrScore", "currentMonths", "combinedMonths", "businessMonths", "buildYear", "odometer", "brokerFee",
]
_POSTCODE_RE = re.compile(r"[0-9]{4}")


def _validate(a: dict) -> None:
    for k in _REQUIRED:
        v = a.get(k)
        if not is_finite(v) or v < 0:
            raise ValueError("Enter a valid non-negative number for " + k)
    if a["amount"] <= 0 or a["months"] <= 0 or a["assetValue"] <= 0 or a["age"] <= 0:
        raise ValueError("Loan amount, term, age and asset value must be positive.")
    pc = a.get("postcode", _UNDEF)
    pcs = pc if isinstance(pc, str) else ("undefined" if pc is _UNDEF else js_str(pc))  # RegExp.test coerces to string
    if not _POSTCODE_RE.fullmatch(pcs):
        raise ValueError("Postcode must have four digits.")
    if a["months"] > 1200:
        raise ValueError("Term is too large.")


def _res(v: Any) -> str:
    return "UNKNOWN" if v is None else ("PASS" if truthy(v) else "FAIL")


def _hard(o: dict) -> list:
    return [c for c in o["checks"] if c["kind"] == "hard"]


def _count(items: list, result: str) -> int:
    return sum(1 for c in items if c["result"] == result)


def _unresolved(o: dict) -> int:
    return _count(o["checks"], "UNKNOWN")


def _fit_guarded(h: list) -> Any:
    # h.length ? Math.round(100 * pass / h.length) : 0
    return js_round(100 * _count(h, "PASS") / len(h)) if h else 0


def _fit_unguarded(h: list) -> Any:
    # Math.round(100 * pass / h.length)  (NaN when there are no hard checks)
    return js_round(100 * _count(h, "PASS") / len(h)) if h else NaN


def _status(failures: int) -> str:
    return "OUTSIDE DOCUMENTED POLICY" if failures else "REVIEW REQUIRED"


def _cmp_failures(x: dict, y: dict) -> Any:
    return x["failures"] - y["failures"]


def _total_cost(o: dict) -> Any:
    # o.costs?.[1].totalCost ?? Infinity
    c = o.get("costs")
    if c is None:
        return INF
    return nullish(c[1].get("totalCost"), INF)


def _match_v1(a: dict) -> list:
    _validate(a)
    product = a.get("product")
    if product == "commercial" or product == "motorbike":
        return []
    out: list = []

    def make(lender: str, prod: str) -> dict:
        return {
            "lender": lender, "product": prod, "checks": [], "rate": None, "publishedComparison": None,
            "approvalProbability": None, "approvalExplanation": "Not estimated: no calibrated lender outcome model supplied.",
            "fees": None, "costs": None, "scope": "Partial document-based screen; lender assessment required.",
        }

    def check(o: dict, id: str, label: str, passed: Any, source: str, page: Any = None, kind: str = "hard") -> None:
        src = SOURCES.get(source)
        o["checks"].append({
            "id": id, "label": label, "result": _res(passed), "source": source,
            "page": nullish(page, src.get("page") if src else None, None), "kind": kind,
        })

    def review(o: dict, id: str, label: str, source: str, page: Any = None) -> None:
        check(o, id, label, None, source, page, "review")

    def finish(o: dict) -> None:
        hard = _hard(o)
        failed = _count(hard, "FAIL")
        o["status"] = _status(failed)
        o["knownPolicyFit"] = _fit_guarded(hard)
        o["unresolved"] = _unresolved(o)
        o["failures"] = failed
        out.append(o)

    amount, months, age, asset_age = a["amount"], a["months"], a["age"], a["assetAge"]
    if product in ("car", "caravan"):
        for type_ in ("fixed", "variable"):
            o = make("Firstmac", js_str(product) + " / " + type_)
            check(o, "FM-age", "Age 18 or above", age >= 18, "F3")
            check(o, "FM-residency", "Australian citizen or permanent resident", a.get("residency") in ("citizen", "pr"), "F3")
            check(o, "FM-licence", "Open or provisional Australian driver licence", a.get("licence") == "open" or a.get("licence") == "provisional", "F3")
            check(o, "FM-amount", "Cash request $10,000 to age-dependent maximum", amount >= 10000 and amount <= (50000 if asset_age >= 8 else 150000), "F2")
            check(o, "FM-term", "Term 36–84 months; maximum 60 for cars age 8+",
                  months >= 36 and months <= 84 and not (product == "car" and asset_age >= 8 and months > 60), "F2")
            check(o, "FM-assetAge", "Asset start age: car ≤12, caravan ≤7", asset_age <= (12 if product == "car" else 7), "F2")
            check(o, "FM-endAge", "Asset end age no more than 15 years", asset_age + months / 12 <= 15, "F4")
            check(o, "FM-postcode", "Postcode outside excluded list", not excluded(a.get("postcode")), "F7")
            if product == "caravan":
                check(o, "FM-homeowner", "Caravan applicants must be homeowners", a.get("housing") == "owner", "F2")
            new_eligible = a.get("condition") == "new" and asset_age <= 1.5 and a["odometer"] < 7500
            by = a["buildYear"]
            if new_eligible:
                index = 0 if (a.get("powertrain") == "ev" and product == "car") else 1  # New Green Car: fully electric only
            else:
                index = 2 if (by >= 2023 and by <= 2026) else 3 if by >= 2021 else 4 if by >= 2019 else 5
            r = FM_RATES[index]
            load = 0 if a.get("housing") == "owner" else 1.2
            o["rate"] = [r[2 if type_ == "fixed" else 4] + load, r[1 if type_ == "fixed" else 3] + load]
            review(o, "FM-price", "Range uses BID/base through standard rate; broker quote and Edge loading eligibility need confirmation", "F1")
            if by < 2014 or by > 2026 or abs(2026 - by - asset_age) > 1.5:
                review(o, "FM-year", "Build year and asset age inconsistent with 2026 bulletin", "F1")
            cap = 1210 if amount < 50000 else 1650 if amount < 100000 else 1980
            check(o, "FM-origination", "Entered origination fee within GST-inclusive maximum " + js_str(cap), a["brokerFee"] <= cap, "F2")
            o["fees"] = {
                "establishment": 599 if a.get("sale") == "private" else 499, "monthly": 8, "ppsr": 0, "inspection": 0,
                "privateSale": 0, "annual": 0, "discharge": 0, "brokerCap": cap,
                "earlyExit": "$700 years 1–2; $500 subsequent years, excluding final year" if type_ == "fixed" else "$0",
                "default": "$85 after 20 days", "dishonour": "$20",
                "unknown": "PPSR and other third-party costs not specified; $0 here is an estimate assumption.",
            }
            review(o, "FM-credit", "Lender credit score cutoff unavailable; current credit guidelines and serviceability calculator required", "F3")
            review(o, "FM-TMD", "Firstmac TMD not attached", "F1")
            review(o, "FM-feeBasis", "Confirm amount-cap basis and fee financing permission; origination cap basis uses cash request provisionally", "F2")
            review(o, "FM-condition", "Insurance, ID, supporting documents and bank conduct require evidence", "F3")
            if a.get("sale") == "private":
                review(o, "FM-private", "Verimoto, seller payout, invoice, arm’s length sale and clean PPSR required", "F5")
            o["costs"] = [costs(a, rate, o["fees"]) for rate in o["rate"]]
            check(o, "FM-cashflow", "Illustrative monthly surplus at upper rate is non-negative",
                  a["netMonthly"] - a["expenses"] - a["commitments"] - o["costs"][1]["monthly"] >= 0, "F3", 1, "illustrative")
            finish(o)

    o = make("Wisr", "Unsecured personal" if product == "personal" else "Secured personal" if product == "securedPersonal" else "Secured vehicle")
    personal = product in ("personal", "securedPersonal")
    secured = product != "personal"
    score = a["score"]
    check(o, "W-age", "Over 18 (pack); exactly 18 requires TMD/pack reconciliation", True if age > 18 else False if age < 18 else None, "W", 16)
    check(o, "W-residency", "Citizen, permanent resident or eligible NZ citizen",
          None if a.get("residency") == "nz" else a.get("residency") in ("citizen", "pr"), "W", 16)
    check(o, "W-income", "Single applicant gross income ≥$25,000", a["grossIncome"] >= 25000, "W", 16)
    bk = a.get("bankruptcy")
    check(o, "W-bankruptcy", "No current or discharged bankruptcy", True if bk == "none" else None if bk == "unknown" else False, "W", 16)
    adv = a.get("adverse")
    check(o, "W-adverse", "No policy-excluded defaults, collections or repayment history",
          True if adv == "none" else None if adv == "unknown" else False, "W", 16)
    emp = a.get("employment")
    employment = (a["businessMonths"] > 12 if emp == "self"
                  else (a["currentMonths"] > 4 and a["combinedMonths"] > 6) if emp == "casual"
                  else a["combinedMonths"] > 6)
    check(o, "W-employment", "Employment tenure: PAYG >6 combined months; casual >4 current and >6 combined; self-employed >12 months",
          employment, "W", 16)
    thr = 450 if personal else 350
    pg = 7 if personal else 12
    check(o, "W-score", "Equifax greater than " + js_str(thr), score > thr, "W", pg)
    check(o, "W-illion", "Illion greater than " + js_str(thr) + "; 0 means missing", None if a["illion"] == 0 else a["illion"] > thr, "W", pg)
    check(o, "W-internal", "Wisr internal score >500; 0 means not available", None if a["wisrScore"] == 0 else a["wisrScore"] > 500, "W", pg)
    check(o, "W-term", "Term must be 36, 60 or 84 months", months in (36, 60, 84), "W", 7)
    if personal:
        b = next((b for b in PL_BANDS if score >= b["min"]), None)
        if b:
            sp = product == "securedPersonal"
            # PARITY NOTE: JS assigns the shared PL_BANDS arrays by reference; nothing mutates them, so a copy is returned here.
            o["rate"] = list(b["securedRate"] if sp else b["rate"])
            o["publishedComparison"] = list(b["securedCR"] if sp else b["cr"])
            o["maxAmount"] = b["securedMax"] if sp else b["max"]
        o["fees"] = {
            "establishment": 575 if amount <= 20000 else 650 if amount < 35000 else 795 if amount > 35000 else 650,
            "monthly": 10 if secured else 0, "ppsr": 10 if secured else 0, "inspection": 50 if secured else 0,
            "privateSale": 0, "annual": 0, "earlyExit": "Nil", "default": "Not supplied", "dishonour": "Not supplied",
            "unknown": "Broker cap and default/dishonour charges need confirmation.",
        }
        if amount == 35000:
            review(o, "W-fee35000", "Exactly $35,000 omitted from establishment-fee bands; $650 provisional", "W", 10)
        review(o, "W-feeBasis", "Confirm fee tiers use cash request or total amount of credit; fee used is provisional", "W", 10)
        review(o, "W-price", "Personal rate is a band, determined by lender enquiry, property status and amount", "W",
               9 if product == "securedPersonal" else 8)
        if secured:
            check(o, "W-securityAge", "Secured personal asset start age ≤13", asset_age <= 13, "W", 9)
            limit = 180 if amount > 62000 else 350
            check(o, "W-securityLVR", "Secured personal indicative LVR ≤" + js_str(limit) + "%", (100 * amount) / a["assetValue"] <= limit, "W", 9)
            review(o, "W-security", "Confirm unencumbered acceptable asset or eligible refinance and no-bank-statement LVR setting", "W", 9)
        o["comparisonBasis"] = ("Published example: $30,000 / 60 months, $650 establishment. Secured-personal footnote describes an unsecured "
                                "loan and omits its account fee: lender clarification required; do not use for ranking.")
    else:
        h = a.get("housing")
        table = SV_RATES.get(h) if isinstance(h, str) else None
        if table is None:
            raise TypeError("Cannot read properties of undefined (reading 'find')")
        b = next((b for b in table if score >= b["min"]), None)
        idx = 0 if asset_age < 1 else 1 if asset_age < 5 else 2 if asset_age < 8 else 3
        if b:
            rate = b["r"][idx] - (0.5 if truthy(a.get("green")) else 0)
            o["rate"] = [rate, rate]
            o["publishedComparison"] = [b["cr"], b["cr"]]
        o["maxAmount"] = 150000 if score > 640 else 80000 if score >= 450 else 35000
        if age < 26 and a["grossIncome"] < 70000:
            o["maxAmount"] = min(o["maxAmount"], 35000)
        if score == 640:
            review(o, "W-score640", "Exactly 640 omitted from maximum-lend bands; $80k provisional", "W", 13)
        o["fees"] = {
            "establishment": 560 if amount < 30000 else 670 if amount < 60000 else 780, "monthly": 10, "ppsr": 10, "inspection": 0,
            "privateSale": 50 if a.get("sale") == "private" else 0, "annual": 0, "earlyExit": "Nil", "default": "Not supplied",
            "dishonour": "Not supplied", "unknown": "Broker cap, inspections, default and dishonour charges need confirmation.",
        }
        check(o, "W-assetAge", "Vehicle start age ≤13; end age ≤20", asset_age <= 13 and asset_age + months / 12 <= 20, "W", 12)
        if asset_age + months / 12 > 15:
            check(o, "W-oldScore", "Vehicle end age >15 requires score >640", score > 640, "W", 12)
        lvr = 180
        if score < 640:
            lvr = min(lvr, 150)
        if amount > 80000 or asset_age + months / 12 >= 11:
            lvr = min(lvr, 130)
        check(o, "W-LVR", "Conservative provisional LVR cap " + js_str(lvr) + "% — review only", (100 * amount) / a["assetValue"] <= lvr,
              "W", 13, "illustrative")
        review(o, "W-LVRconflict", "Pack p12 says 180%; p13 has overlapping NAF/score rules. Confirm precedence and NAF basis", "W", 13)
        review(o, "W-quote", "BID rate subject to lender assessment; loyalty discount not applied; quote required", "W", 13)
        review(o, "W-feeBasis", "Fee tiers currently use cash request; confirm total-credit basis and financing permission", "W", 15)
        review(o, "W-security", "Registered, roadworthy, not stolen/written off, no grey import or mixed purpose; comprehensive insurance required",
               "W", 12)
        o["comparisonBasis"] = ("Published $30,000 secured loan, new asset, 60 months, $560 establishment and $10/month. Published comparison "
                                "rate remains the new-asset example; not recalculated for age, EV discount or customer amount. Page 15 fee for "
                                "$30k is $670: resolve discrepancy.")
    if truthy(o["rate"]):
        o["costs"] = [costs(a, rate, o["fees"]) for rate in o["rate"]]
        financed = o["costs"][1]["principal"]
        max_amount = o.get("maxAmount", _UNDEF)
        check(o, "W-amount", "Total financed amount within score-based cap " + ("undefined" if max_amount is _UNDEF else js_str(max_amount)),
              (amount >= 5000 if personal else financed >= 10570) and (False if max_amount is _UNDEF else financed <= max_amount),
              "W", (9 if secured else 8) if personal else 13)
        review(o, "W-capBasis", "Confirm whether cash-paid fees still count toward lender amount/exposure caps", "W", 4)
        if secured:
            review(o, "W-financedLVR", "LVR screen uses cash request; confirm NAF definition and include financed fees in lender calculator",
                   "W", 9 if personal else 13)
        check(o, "W-surplus", "Illustrative yearly surplus ≥$100; not official lender serviceability",
              (a["netMonthly"] - a["expenses"] - a["commitments"] - o["costs"][1]["monthly"]) * 12 >= 100, "W", 18, "illustrative")
    review(o, "W-brokerCap", "Broker fee maximum depends on aggregator; not supplied", "W", 10 if personal else 15)
    review(o, "W-purpose", "Objectives, acceptable purpose, identity, address stability and account conduct require verification", "W", 18)
    review(o, "W-TMD", "May 2025 TMD: annual review date passed; obtain current TMD and full credit policy", "WT1", 3)
    if not personal:
        o["checks"][-1]["source"] = "WT2"
    review(o, "W-conflicts", "Inclusive pricing bands versus strict score cutoffs; Wisr/Illion conditions differ between pp7 and 18", "W", 18)
    finish(o)
    return js_sorted(out, lambda x, y: _or_num(x["failures"] - y["failures"], lambda: _total_cost(x) - _total_cost(y)))


def _or_num(first: Any, rest: Any) -> Any:
    """`first || rest()` for numeric comparator chains (0 and NaN fall through)."""
    return first if truthy(first) else rest()


# ════════════════════════════════════════════════════════════════════════════
# Layer v1.1.0 — Liberty / Latitude extension
# ════════════════════════════════════════════════════════════════════════════
SOURCES.update({
    "LC": {"file": "160610-aumotconsumerintroducerguide (8).pdf", "page": 1, "date": "2026-06-09", "title": "Liberty consumer motor guide"},
    "LB": {"file": "160610-aumotcommercialintroducerguide (6).pdf", "page": 2, "date": "2026-06-09", "title": "Liberty commercial motor guide"},
    "LV": {"file": "au mot caravan introducer guide.pdf", "page": 1, "date": "2026-06-09", "title": "Liberty caravan guide"},
    "LT": {"file": "tmdlibertyassetloanmotorandcaravan (4).pdf", "page": 1, "date": "2025-10-05",
           "title": "Liberty consumer asset TMD; review at least every 24 months"},
    "LI": {"file": "Latitude income.pdf", "page": 1, "date": None,
           "title": "Latitude income policy; page versions include April 2026 v9; no single effective date confirmed"},
    "LS": {"file": "Latitude bank statements.pdf", "page": 1, "date": "2026-05", "title": "Latitude bank statements May2026_v5"},
    "LA": {"file": "Latitude assets.pdf", "page": 1, "date": "2026-05", "title": "Latitude asset overview v9 and security table v6"},
    "LR": {"file": "Latitude credit risk.pdf", "page": 1, "date": "2026-05", "title": "Latitude credit risk May2026_v3"},
})
_LIB_G = ["AAA", "AA", "A+", "A", "B+", "B", "C"]
_LIB_CONSUMER_RATES = [
    [8.99, 9.59, 10.49, 12.49, 14.39, 16.59, 18.49],
    [9.69, 10.09, 11.29, 13.49, 15.39, 17.89, 19.49],
    [10.49, 10.99, 12.79, 14.49, 16.39, 18.89, 19.99],
    [10.49, 11.49, 13.29, 14.99, 16.89, 19.39, 19.99],
]
_LIB_CARAVAN_RATES = [[9.49, 9.99, 11.49], [9.99, 10.79, 12.49], [10.49, 11.99, 12.99], [10.99, 12.99, 14.49]]
_LIB_COMMERCIAL_GRADES = ["AAA", "AA", "A", "B", "C"]
_LIB_COMMERCIAL_RATES = [
    [6.79, 8.29, 9.49, 11.99, 16.49],
    [8.29, 9.49, 10.29, 12.49, 16.99],
    [9.29, 9.79, 11.29, 12.99, 17.49],
    [9.79, 10.29, 11.49, 13.99, 17.99],
]
ADDITIONAL_DATA: dict = {
    "consumer": {"source": "LC", "grades": _LIB_G, "rates": _LIB_CONSUMER_RATES, "equalisationPercent": [0, 0, 0, 2, 3, 9, 10]},
    "caravan": {"source": "LV", "grades": _LIB_G[0:3], "rates": _LIB_CARAVAN_RATES, "equalisationPercent": [0, 0, 3]},
    "commercial": {"source": "LB", "grades": _LIB_COMMERCIAL_GRADES, "rates": _LIB_COMMERCIAL_RATES, "equalisationPercent": [0, 0, 1, 3, 8]},
    "latitude": {"pricing": None, "feeSchedule": None, "brokerageCap": 2500, "source": "LA"},
}


def _add(o: dict, id: str, label: str, value: Any, source: str, page: Any = 1, kind: str = "hard") -> None:
    o["checks"].append({"id": id, "label": label, "result": _res(value), "source": source, "page": page, "kind": kind})


def _unknown(o: dict, id: str, label: str, s: str, p: Any = 1) -> None:
    _add(o, id, label, None, s, p, "review")


def _make11(lender: str, product: str) -> dict:
    return {
        "lender": lender, "product": product, "checks": [], "rate": None, "publishedComparison": None, "approvalProbability": None,
        "approvalExplanation": "No calibrated lender approval model supplied.", "fees": None, "costs": None,
        "scope": "Partial broker policy screen; scenario grade is not assigned by the engine.",
    }


def _finish11(o: dict) -> dict:
    h = _hard(o)
    o["failures"] = _count(h, "FAIL")
    o["status"] = _status(o["failures"])
    o["knownPolicyFit"] = _fit_guarded(h)
    o["unresolved"] = _unresolved(o)
    return o


def _cost11(a: dict, rate: Any, fees: dict) -> dict:
    extra = nullish(fees.get("equalisation"), 0)
    c = costs(a, rate, {**fees, "establishment": _n0(fees.get("establishment")) + extra})
    discharge = nullish(fees.get("discharge"), 0)
    c["totalPayments"] += discharge
    c["totalCost"] += discharge
    c["dischargeAtMaturity"] = discharge
    return c


def _index_of(lst: list, v: Any) -> int:
    return lst.index(v) if isinstance(v, str) and v in lst else -1


def _liberty(a: dict) -> dict:
    product = a.get("product")
    commercial = product == "commercial"
    caravan = product == "caravan"
    source = "LB" if commercial else "LV" if caravan else "LC"
    grades = _LIB_COMMERCIAL_GRADES if commercial else _LIB_G[0:3] if caravan else _LIB_G
    i = _index_of(grades, nullish(a.get("libertyGrade"), "unassigned"))
    known = i >= 0 and product != "motorbike"
    amount, months, asset_age = a["amount"], a["months"], a["assetAge"]
    kind_label = ("Commercial motor" if commercial else "Consumer caravan" if caravan
                  else "Consumer motorbike — pricing unconfirmed" if product == "motorbike" else "Consumer motor")
    o = _make11("Liberty", kind_label + " / " + (grades[i] + " scenario" if known else "grade/pricing unassigned"))
    cap: Any = None
    ltv: Any = 150
    _add(o, "LIB-min", "Commercial minimum loan amount not supplied" if commercial else "At least $5,000 per introducer guide",
         None if commercial else amount >= 5000, source)
    if not commercial:
        _add(o, "LIB-residency", "Australian citizen / PR living in Australia", a.get("residency") == "citizen" or a.get("residency") == "pr", "LT")
        if amount == 5000:
            _unknown(o, "LIB-5000", "Guide permits $5k; TMD says more than $5k — reconcile", "LT")
        _unknown(o, "LIB-age", "Minimum borrower age not specified in attached guide/TMD; confirm", "LT")
        _add(o, "LIB-licence", "Valid driver licence (type acceptance requires verification)", None if a.get("licence") != "none" else False, source)
    if known:
        row = 0 if a.get("condition") == "new" else 1 if asset_age < 5 else 2 if asset_age < 10 else 3
        rates = _LIB_COMMERCIAL_RATES if commercial else _LIB_CARAVAN_RATES if caravan else _LIB_CONSUMER_RATES
        r = rates[row][i]
        ltv_value = (100 * amount) / a["assetValue"]
        if not commercial and not caravan:
            r += 0.3 if ltv_value > 135 else 0.15 if ltv_value > 120 else 0
        if not caravan and a.get("plugInElectric") == "yes":
            r -= 0.25
        o["rate"] = [r, r]
        if commercial:
            owner = a.get("housing") == "owner"
            g = grades[i]
            cap = 100000 if (g == "AAA" or g == "AA") else 80000 if g == "A" else 50000 if g == "B" else 50000 if owner else 35000
            if a.get("gstRegistered") == "no":
                cap = min(cap, 35000)
            gst_months = 0
            if g == "AAA":
                req_months, score, ltv = 36, 750, 120
            elif g == "AA":
                req_months, score, ltv = 12, 600, 150
            elif g == "A":
                req_months = 12 if owner else 24
                score = 500 if owner else 600
                ltv = 150 if owner else 100
            elif g == "B":
                req_months = 24
                score = 400 if owner else 500
                ltv = 120 if owner else 90
            else:
                req_months, score = 12, 400
                ltv = 100 if owner else 80
            if g == "AAA": gst_months = 36
            if g == "AA": gst_months = 12
            if g == "A" and not owner: gst_months = 24
            _add(o, "LIB-occupancy", "Scenario-grade occupancy permitted",
                 owner if (g == "AAA" or g == "AA") else a.get("housing") in ("owner", "rent"), source, 2)
            _add(o, "LIB-business", "Time in business >" + js_str(req_months) + " months; PAYG allowance exceptions require review",
                 a["businessMonths"] > req_months, source, 2)
            apply_score = a.get("applyScore")
            _add(o, "LIB-applyScore", "Equifax APPLY score ≥" + js_str(score) + " (not OneScore)",
                 None if not truthy(apply_score) else apply_score >= score, source, 2)
            if gst_months:
                gst = a.get("gstRegistered")
                _add(o, "LIB-GST", "GST registration >" + js_str(gst_months) + " months",
                     None if gst == "unknown" else (gst == "yes" and num_or_nan(a.get("gstMonths")) > gst_months), source, 2)
            elif a.get("gstRegistered") == "unknown":
                _unknown(o, "LIB-GSTcap", "GST status needed; unregistered maximum $35k", source, 2)
            if g == "AAA" or g == "AA" or (g == "A" and not owner):
                adv = a.get("adverse")
                _add(o, "LIB-credit", "No adverse credit for scenario grade", True if adv == "none" else None if adv == "unknown" else False, source, 2)
            else:
                _unknown(o, "LIB-credit", "Grade-specific adverse history requires review; A homeowner allows limited older non-financial defaults",
                         source, 2)
            if g == "A" and not owner:
                _unknown(o, "LIB-priorLoan", "Renter A grade requires prior A-rated car loan >12 months", source, 2)
            tmax = 84 if i <= 2 else 60
            _add(o, "LIB-term", "Commercial scenario grade maximum " + js_str(tmax) + " months; minimum term needs confirmation",
                 months <= tmax, source, 1)
            _unknown(o, "LIB-doc", "Full-doc, low-doc, replacement, PAYG allowance or startup pathway must be selected and verified; startup AA/A only",
                     source, 2)
        else:
            if caravan:
                if a["age"] < 23:
                    _unknown(o, "LIB-young", "Caravan cap for applicants under23 not supplied", source)
                else:
                    cap = [150000, 75000, 50000][i]
                ltv = [150, 120, 90][i] if amount < 10000 else 150
                if i == 0:
                    _add(o, "LIB-homeowner", "Caravan AAA requires homeowner", a.get("housing") == "owner", source)
                if a.get("housing") != "owner":
                    _unknown(o, "LIB-deposit", "Non-homeowner caravan needs25% deposit; not inferred from valuation", source)
                _add(o, "LIB-security", "Caravan end age ≤20 years; exclusions still need review", asset_age + months / 12 <= 20, source)
            else:
                if a["age"] < 23:
                    cap = 35000 if i == 0 else 30000 if i == 1 else 25000
                else:
                    cap = 100000 if i == 0 else 75000 if i == 1 else 50000
                ltv = (150 if i == 0 else 120) if amount < 10000 else 150
                if i < 2:
                    _add(o, "LIB-owner", "AAA/AA consumer grade requires homeowner", a.get("housing") == "owner", source)
                if i <= 2:
                    threshold = [741, 621, 461][i] if a.get("housing") == "owner" else 741
                    cs = a.get("comprehensiveScore")
                    _add(o, "LIB-comprehensive", "Comprehensive score ≥" + js_str(threshold) + "; not interchangeable with OneScore",
                         None if not truthy(cs) else cs >= threshold, source)
                else:
                    _unknown(o, "LIB-score", "Minimum comprehensive score depends on complete borrower profile", source)
                if i >= 4:
                    _unknown(o, "LIB-statements", "B+/B/C requires3 months transactional bank statements", source)
                _unknown(o, "LIB-endAge", "Consumer motor maximum age without balloon not supplied", source)
            tmax = 84 if i <= 1 else 60
            _add(o, "LIB-term", "Grade term 24–" + js_str(tmax) + " months", months >= 24 and months <= tmax, source)
        if cap is not None:
            _add(o, "LIB-cap", "Scenario cash request ≤" + js_str(cap) + "; fee inclusion basis needs confirmation", amount <= cap, source,
                 2 if commercial else 1)
        _add(o, "LIB-LTV", "Scenario LTV ≤" + js_str(ltv) + "%; entered value must be Glass valuation", (100 * amount) / a["assetValue"] <= ltv,
             source, 2 if commercial else 1, "illustrative")
    else:
        _unknown(o, "LIB-grade", "Lender risk grade unassigned: pricing, caps, tenure, score and term details need quote", source)
    max_broker = 1400 if caravan else 1950
    broker = a["brokerFee"]
    _add(o, "LIB-broker", "Actual variable brokerage ≤" + js_str(max_broker) + (" and10% of NAF" if commercial else ""),
         broker <= max_broker and (not commercial or broker <= 0.1 * amount), source)
    if known:
        pct = [0, 0, 1, 3, 8][i] if commercial else [0, 0, 3][i] if caravan else [0, 0, 0, 2, 3, 9, 10][i]
        eq = (amount * pct) / 100
    else:
        eq = None
    o["fees"] = {
        "establishment": 595,
        "monthly": 15 if (not commercial and not caravan and amount < 10000) else 10,
        "ppsr": None, "inspection": None, "privateSale": None, "annual": None,
        "discharge": None if commercial else 125,
        "equalisation": eq,
        "brokerCap": min(1950, 0.1 * amount) if commercial else max_broker,
        "earlyExit": "May apply; amount not supplied" if commercial else "$245 predetermination; break costs may also apply",
        "default": "Not supplied", "dishonour": "Not supplied",
        "unknown": ("PPSR, inspections, government discharge charges and other unlisted fees are UNKNOWN, not zero. Totals exclude them. "
                    "Equalisation varies by grade; quote required."),
    }
    if truthy(o["rate"]):
        o["costs"] = [_cost11(a, rate, {**o["fees"], "ppsr": 0, "inspection": 0, "privateSale": 0}) for rate in o["rate"]]
        o["costEstimateIncomplete"] = True
    o["comparisonBasis"] = ("No published comparison rate supplied. Liberty total is a partial estimate including known equalisation and "
                            "consumer discharge administration; missing third-party costs excluded.")
    _unknown(o, "LIB-finalGrade", "Selected grade is a scenario only; Liberty assigns grade using full borrower profile", source)
    _unknown(o, "LIB-feeBasis", "Confirm NAF, amount-cap basis, financing permission and equalisation/application-fee treatment", source)
    _unknown(o, "LIB-evidence", "Income documents, living-expense benchmark, policy currency and insurance require lender verification", source)
    _unknown(o, "LIB-balloon", "Zero-balloon model; balloon eligibility and residual calculations not activated", source)
    return _finish11(o)


_LAT_CRITERIA = [
    "RHI3+ within3m (both bureaus)", "Latitude delinquency>30days", "Unpaid default>$1k within12m", "Commercial file default within5y",
    "Bankruptcy/summons/judgments within7y", "Latitude decline within30days", "Current credit-file hardship", "More than4 topups within12m",
    "Bureau file ban",
]


def _latitude(a: dict) -> dict:
    product = a.get("product")
    secured = product != "personal"
    motor = product in ("car", "caravan", "motorbike")
    amount, months = a["amount"], a["months"]
    o = _make11("Latitude", "Consumer asset finance" if motor else "Secured personal" if secured else "Unsecured personal")
    _add(o, "LAT-age", "Age18 or older", a["age"] >= 18, "LR")
    _add(o, "LAT-residency", "Citizen, PR or eligible SCV holder", None if a.get("residency") == "nz" else a.get("residency") in ("citizen", "pr"), "LR")
    _add(o, "LAT-income", "Gross annual income ≥$25,000", a["grossIncome"] >= 25000, "LR")
    gs = a.get("governmentShare")
    _add(o, "LAT-benefits", "Government/CSA share of primary income must be below50%", None if (gs is None or gs < 0) else gs < 50, "LR")
    em = a.get("emailAvailable")
    _add(o, "LAT-email", "Applicant has email address", True if em == "yes" else False if em == "no" else None, "LR")
    _add(o, "LAT-term", "Term24–84 months", months >= 24 and months <= 84, "LA", 2)
    _add(o, "LAT-amount", "Asset minimum $5k; personal minimum not supplied", amount >= 5000 if motor else None, "LA", 2)
    _add(o, "LAT-broker", "Brokerage ≤$2,500", a["brokerFee"] <= 2500, "LA")
    if amount > 200000:
        _unknown(o, "LAT-large", "Above$200k requires RM policy/pricing confirmation", "LA")
    if motor:
        _add(o, "LAT-endAge", "Asset end age ≤25 years; above needs RM referral", a["assetAge"] + months / 12 <= 25, "LA", 2, "illustrative")
        _add(o, "LAT-LVR", "LVR≤200%; above needs RM referral", (100 * amount) / a["assetValue"] <= 200, "LA", 2, "illustrative")
        if product == "caravan":
            pr = a.get("primaryResidence")
            _add(o, "LAT-residence", "Caravan/tiny/portable home cannot be primary residence collateral",
                 False if pr == "yes" else True if pr == "no" else None, "LA", 2)
        _unknown(o, "LAT-asset", "No commercial-use or previous write-off collateral; private-sale evidence and insurance required", "LA", 2)
    elif secured:
        _add(o, "LAT-securityValue", "Personal-loan security minimum$10,000; no published asset age/LVR limit", a["assetValue"] >= 10000, "LA", 2)
    emp = a.get("employment")
    if emp == "casual":
        cd = nullish(a.get("currentDays"), 0)
        _add(o, "LAT-casual", "Casual/seasonal/temp minimum60 days; exact start date required", a.get("currentDays") >= 60 if cd > 0 else None, "LI")
    if emp == "payg" and a["currentMonths"] < 2:
        _unknown(o, "LAT-newRole", "New permanent/fixed-term role under60 days requires contract+payslip", "LI")
    if emp == "self":
        _add(o, "LAT-ABN", "ABN registration minimum12 months", a.get("abnMonths") >= 12 if nullish(a.get("abnMonths"), 0) > 0 else None, "LA")
        _unknown(o, "LAT-self", "Accountant/tax evidence; accountant relationship≥12m; income≥75k requires GST", "LI", 2)
    _unknown(o, "LAT-incomeDocs",
             "Income verification: recent90-day statements OR qualifying payslip/ATO method; source-specific documents required", "LI")
    la = a.get("latitudeAdverse")
    for n, crit in enumerate(_LAT_CRITERIA):
        _add(o, "LAT-credit-" + js_str(n), crit + " absent", True if la == "clear" else None, "LR")
    if la == "present":
        _unknown(o, "LAT-creditDetail", "Excluded credit event declared: obtain specific event/date before applying decline rule", "LR")
    c24 = a.get("credit24")
    if c24 == "no":
        _unknown(o, "LAT-statements", "No active credit24m:90-day salary-account statements required", "LS")
        illion = a["illion"]
        le = a.get("latitudeEquifax")
        _add(o, "LAT-thin", "Thin-file rule: Illion≥401; if401–600 Equifax≥601; score model must be confirmed",
             None if (illion == 0 or not truthy(le)) else (illion >= 401 and (illion > 600 or le >= 601)), "LR")
    elif c24 != "yes":
        _unknown(o, "LAT-credit24", "Active credit history during last24m must be verified", "LR")
    if a.get("housing") == "other":
        _unknown(o, "LAT-boarding", "New-to-Latitude+boarding with parents+tier≥19 requires90-day primary-account statements", "LS")
    gm = a.get("gamblingShare")
    _add(o, "LAT-gambling", "Gambling share of income must not exceed30%", None if (gm is None or gm < 0) else gm <= 30, "LR")
    pd, dh = a.get("payday"), a.get("dishonours")
    _add(o, "LAT-paydayDishonour", "No combined payday loans AND dishonours",
         False if (pd == "yes" and dh == "yes") else True if (pd == "no" or dh == "no") else None, "LS")
    _unknown(o, "LAT-conduct",
             "Refer3+ dishonours,3+ reversals,5+ overdrawns and flagged income discrepancies; single factors alone are not automatic decline", "LS")
    _unknown(o, "LAT-scorecard", "Internal scorecard/quote required; new personal borrower+tier20–23+risk grade4 is excluded", "LR")
    o["fees"] = {
        "establishment": None, "monthly": None, "ppsr": None, "inspection": None, "privateSale": None, "annual": None, "discharge": None,
        "brokerCap": 2500, "earlyExit": "Variable: no early repayment/termination fee per overview; fixed: not supplied",
        "default": "Not supplied", "dishonour": "Not supplied",
        "unknown": "No complete rate card or fee schedule supplied. No repayment or total cost is calculated. Unknown fees are never modelled as zero.",
    }
    o["comparisonBasis"] = "No published comparison rate or interest rate supplied. Obtain Rate Estimate and full lender fee schedule."
    _unknown(o, "LAT-TMD", "Latitude TMD and complete current product/credit policy not supplied", "LR")
    return _finish11(o)


def _match_v1_1(a: dict) -> list:
    product = a.get("product")
    if product == "commercial" or product == "motorbike":
        _match_v1({**a, "product": "car"})  # JS runs the v1 screen for its validation/throw side effects only
    base = [] if (product == "commercial" or product == "motorbike") else _match_v1(a)
    if product == "commercial":
        if not (a["amount"] > 0 and a["months"] > 0 and a["assetValue"] > 0):
            raise ValueError("Enter positive amount, term and asset value.")
        return [_liberty(a)]
    if product in ("car", "caravan", "motorbike"):
        base.append(_liberty(a))
    if product in ("car", "caravan", "motorbike", "personal", "securedPersonal"):
        base.append(_latitude(a))
    return js_sorted(base, _cmp_failures)


# ════════════════════════════════════════════════════════════════════════════
# Layer v1.2.0 — NOW Finance personal lending extension
# ════════════════════════════════════════════════════════════════════════════
SOURCES.update({
    "N1": {"file": "now-finance-unsecured-personal-loan-5k-to-50k.pdf", "page": 1, "date": "2025-08-15", "title": "NOW unsecured features V3; supplement only"},
    "N2": {"file": "now-finance-secured-personal-loan-15k-to-50k.pdf", "page": 1, "date": "2025-08-15",
           "title": "NOW secured $15k–$50k V3; 33% security coverage"},
    "N3": {"file": "now-finance-secured-personal-loan-50k-to-100k.pdf", "page": 1, "date": "2025-08-15",
           "title": "NOW secured $50,001–$100k V3; 60% coverage; stale fee paragraph"},
    "N4": {"file": "Personal-Loan-product-guide-10.09.26.pdf", "page": 3, "date": "2026-09-10",
           "title": "NOW product guide V12; primary source for current snapshot"},
})
NOW_DATA: dict = {
    "source": "N4", "pages": [2, 3], "unsecuredRate": [5.95, 26.95], "securedRate": [5.95, 21.65],
    "brokerageTiers": [
        {"min": 5000, "max": 7999, "cap": 550}, {"min": 8000, "max": 9999, "cap": 880}, {"min": 10000, "max": 19999, "cap": 990},
        {"min": 20000, "max": 39999, "cap": 1990}, {"min": 40000, "max": None, "cap": 2500},
    ],
    "securedLVR": {"low": 300, "high": 166}, "legacyCoverage": {"low": 0.33, "high": 0.6},
    "lenderEstablishment": 0, "ongoing": 0, "earlyTermination": 0,
}


def _now(a: dict) -> dict:
    product = a.get("product")
    unsecured = product == "personal"
    amount, months, broker = a["amount"], a["months"], a["brokerFee"]
    amount_credit = amount + broker
    high = not unsecured and amount_credit > 50000
    o: dict = {
        "lender": "NOW Finance",
        "product": "Unsecured personal" if unsecured else "Secured personal $50,001–$100k" if high else "Secured personal $15k–$50k",
        "checks": [], "rate": [5.95, 26.95] if unsecured else [5.95, 21.65], "publishedComparison": None, "approvalProbability": None,
        "approvalExplanation": "No calibrated outcome model provided.",
        "scope": "Single-applicant source screen; quotes, lender servicing and evidence verification required.",
    }

    def ck(id: str, label: str, v: Any, page: Any = 3, kind: str = "hard", source: str = "N4") -> None:
        o["checks"].append({"id": id, "label": label, "result": _res(v), "source": source, "page": page, "kind": kind})

    def rv(id: str, label: str, page: Any = 3, source: str = "N4") -> None:
        ck(id, label, None, page, "review", source)

    ck("NOW-residency", "Australian/NZ citizen or PR; NZ residence/identity eligibility needs verification",
       None if a.get("residency") == "nz" else a.get("residency") in ("citizen", "pr"))
    ck("NOW-age", "Over18; high secured tier minimum25", a["age"] >= 25 if high else a["age"] > 18)
    if a["age"] <= 21:
        rv("NOW-young", "Applicants21 and under: call BDM")
    min_amt = 5000 if unsecured else 50001 if high else 15000
    ck("NOW-min", "Minimum cash request " + js_str(min_amt) + " plus brokerage; tier basis needs confirmation", amount >= min_amt, 2)
    cap = 50000 if unsecured else 100000 if high else 50000
    if a.get("housing") == "other":
        cap = 40000 if unsecured else 50000
    ck("NOW-cap", "Amount including brokerage ≤" + js_str(cap), amount_credit <= cap, 2)
    if high:
        ck("NOW-boarder", "High secured tier excludes boarding/other accommodation", a.get("housing") != "other")
    ck("NOW-term", "Term18–84 months; unsecured cash request<$8k max36",
       months >= 18 and months <= 84 and (not unsecured or amount >= 8000 or months <= 36))
    ck("NOW-net", "Minimum verified after-tax earnings$425/week; monthly declaration converted at12/52", (a["netMonthly"] * 12) / 52 >= 425)
    cs = a.get("comprehensiveScore")
    ck("NOW-score", "Comprehensive credit score >419; 0 means unavailable", None if not truthy(cs) else cs > 419)
    bk = a.get("bankruptcy")
    ck("NOW-bankruptcy", "Never bankrupt", True if bk == "none" else None if bk == "unknown" else False)
    nc = a.get("nowCredit")
    ck("NOW-credit", "No financial/unpaid defaults, no judgments and at most1 paid telco/utility default",
       True if nc == "clear" else False if nc == "excluded" else None)
    emp = a.get("employment")
    cm = a["currentMonths"]
    if emp == "self":
        ck("NOW-ABN", "Self-employed ABN≥24 months", a.get("abnMonths") >= 24 if nullish(a.get("abnMonths"), 0) > 0 else None)
        rv("NOW-tax", "Completed tax assessment required; verify latest NOA/BAS evidence")
    elif emp == "casual":
        ck("NOW-casual", "Casual current employer>6 months; >3 months is BDM exception pathway", True if cm > 6 else None if cm > 3 else False)
        if cm > 3 and cm <= 6:
            rv("NOW-casualException", "Refer to BDM for3–6 month casual exception")
    else:
        pb = a.get("probation")
        ck("NOW-probation", "Permanent PAYG day1 accepted when not on probation", True if pb == "no" else False if pb == "yes" else None)
    cfm = a.get("creditFileMonths")
    cfm_n = num_or_nan(cfm) if "creditFileMonths" in a else NaN
    if cfm_n > 0 and cfm_n < 12:
        limit = 15000 if unsecured else 25000
        ck("NOW-thinCap", "Credit file<12 months limits total lending to" + js_str(limit), amount_credit <= limit)
    elif not truthy(cfm):
        rv("NOW-fileAge", "Credit file age missing; thin-file caps must be checked")
    npd = a.get("nowPayday")
    ck("NOW-payday", "No active payday loan≤$2k in last6 months when comprehensive score<600",
       None if (not truthy(cs) or npd == "unknown" or not truthy(npd)) else (cs >= 600 or npd == "no"))
    if not unsecured:
        lvr = (100 * amount_credit) / a["assetValue"]
        ck("NOW-security", "Indicative LVR≤" + js_str(166 if high else 300) + "%; entered asset must match lender valuation",
           lvr <= (166 if high else 300), 3, "illustrative")
        if product in ("car", "motorbike") or a.get("nowAsset") == "vehicle":
            ck("NOW-assetAge", "Motor vehicle age at settlement≤" + js_str(12 if high else 16) + " years", a["assetAge"] <= (12 if high else 16))
        rv("NOW-valuation", "Cars/bikes use Glass good wholesale; caravan/boat manually valued; engine uses entered value provisionally", 1,
           "N3" if high else "N2")
        rv("NOW-coverageConflict",
           "2025 coverage33%/60% versus2026 LVR300%/166% are slightly different boundaries; newer LVR used provisionally")
    fee_cap = 550 if amount < 8000 else 880 if amount < 10000 else 990 if amount < 20000 else 1990 if amount < 40000 else 2500
    ck("NOW-broker", "Actual origination fee≤" + js_str(fee_cap) + "; cash-request NAF basis provisional", broker <= fee_cap, 2)
    o["fees"] = {
        "establishment": 0, "monthly": 0, "ppsr": None if unsecured else 0, "inspection": None if unsecured else 0, "privateSale": 0,
        "annual": None, "discharge": None, "equalisation": 0, "brokerCap": fee_cap, "earlyExit": "$0 early termination per supplied guide",
        "default": "Not supplied", "dishonour": "Not supplied",
        "unknown": ("Known lender establishment/ongoing/early termination are$0. Brokerage is separate. Annual, discharge, default and "
                    "dishonour amounts not specifically itemised; totals exclude contingent/unknown charges."),
    }
    per_year = 52 if a.get("nowFrequency") == "weekly" else 26
    n = (months * per_year) / 12
    ff = truthy(a.get("financeFees"))
    principal = amount + (broker if ff else 0)

    def cost_for(rate: Any) -> dict:
        r = rate / 100 / per_year
        payment = (principal * r) / (1 - math.pow(1 + r, -n)) if truthy(r) else principal / n
        sr = (rate + 3) / 100 / per_year
        stress = (principal * sr) / (1 - math.pow(1 + sr, -n))
        total_payments = payment * n + (0 if ff else broker)
        return {
            "principal": principal, "upfront": broker, "monthly": (payment * per_year) / 12, "totalPayments": total_payments,
            "interest": payment * n - principal, "totalCost": total_payments - amount, "stressMonthly": (stress * per_year) / 12,
            "frequency": "weekly" if per_year == 52 else "fortnightly", "periodicPayment": payment, "periodCount": n,
        }

    o["costs"] = [cost_for(rate) for rate in o["rate"]]
    o["comparisonBasis"] = ("No published comparison rate in supplied NOW files. Displayed monthly cost is an equivalent of "
                            + ("weekly" if per_year == 52 else "fortnightly")
                            + " amortisation, not an offered monthly repayment. Actual lender quote governs dates and amounts.")
    rv("NOW-rate", "Risk-based range only; NOW quoting tool required for personalised guaranteed rate", 1)
    rv("NOW-feeBasis", "Confirm NAF tier, inclusive fee limits and fee financing permission", 2)
    rv("NOW-servicing", "Official serviceability calculator required: credit card3.8% basis and HEM/shared expense treatment need verification",
       2, "N1")
    rv("NOW-incomeMix",
       "Income shading: overtime100%, monthly commission/bonus80%, rental90%; benefit share up to50% requires verification")
    rv("NOW-statements",
       "Older guide requires90-day statements for all;2026 settlement needs Digital ID OR illion statements; reconcile complete current evidence requirements",
       2, "N1")
    rv("NOW-ID", "Licence/passport, consent and settlement verification evidence needed")
    rv("NOW-TMD", "NOW TMD and full current underwriting policy not attached")
    h = _hard(o)
    o["failures"] = _count(h, "FAIL")
    o["status"] = _status(o["failures"])
    o["knownPolicyFit"] = _fit_unguarded(h)
    o["unresolved"] = _unresolved(o)
    return o


def _match_v1_2(a: dict) -> list:
    out = _match_v1_1(a)
    if a.get("product") in ("personal", "securedPersonal", "car", "caravan", "motorbike"):
        out.append(_now(a))
    return js_sorted(out, _cmp_failures)


# ════════════════════════════════════════════════════════════════════════════
# Layer — Pepper Money (consumer + commercial screen)
# ════════════════════════════════════════════════════════════════════════════
SOURCES.update({
    "P1": {"file": "Secured Consumer Loan Product Guide.pdf", "page": 1, "date": "2026-08-03", "title": "Pepper secured consumer product guide"},
    "P2": {"file": "Commercial Product Guide (1).pdf", "page": 1, "date": "2026-02-01", "title": "Pepper commercial fast-track/full-doc product guide"},
    "P3": {"file": "Acceptable Visa Summary (6).pdf", "page": 1, "date": "2023-12-06",
           "title": "Pepper visa summary; footer version label differs; current policy needed"},
    "P4": {"file": "Acceptable Income and Support Documentation (4).pdf", "page": 1, "date": "2023-12-06",
           "title": "Pepper income/support guide; dated2023; current policy needed"},
})
PEPPER_DATA: dict = {
    "consumerSource": "P1", "commercialSource": "P2",
    "consumerCaps": {
        "A": {"car": 150000, "caravan": 150000, "motorbike": 55000},
        "B": {"car": 150000, "caravan": 110000, "motorbike": 55000},
        "C": {"car": 40000, "caravan": None, "motorbike": 40000},
    },
    "commercialCaps": {
        "A": {"primary": 300000, "secondary": 150000, "tertiary": 75000},
        "B": {"primary": 150000, "secondary": 100000, "tertiary": 55000},
        "C": {"primary": 40000, "secondary": None, "tertiary": None},
    },
    "consumerEstablishment": {"dealer": 499, "private": 600},
    "consumerMonthly": {"standard": 8.9, "lite": 0},
    "consumerOriginationCap": 1990,
    "commercialFees": None, "rates": None, "comparisonRates": None,
}


def _jsmin_cap(cap: Any, other: Any) -> Any:
    """Math.min(cap, other) where cap may be JS undefined (-> NaN)."""
    return NaN if cap is _UNDEF else min(cap, other)


def _cap_str(cap: Any) -> str:
    return "undefined" if cap is _UNDEF else js_str(cap)


def _pepper(a: dict) -> dict:
    product = a.get("product")
    commercial = product in ("commercial", "equipment")
    s = "P2" if commercial else "P1"
    g = nullish(a.get("pepperTier"), "unassigned")
    known = g in ("A", "B", "C") if isinstance(g, str) else False
    o: dict = {
        "lender": "Pepper Money",
        "product": (("Commercial " + ("equipment" if product == "equipment" else "motor")) if commercial else "Consumer asset")
        + " / " + ("Tier" + g + " scenario" if known else "tier unassigned"),
        "checks": [], "rate": None, "publishedComparison": None, "approvalProbability": None,
        "approvalExplanation": "No calibrated outcome model supplied.", "costs": None,
        "scope": "Partial scenario screen; full quote and tier assignment required.",
    }

    def ck(id: str, label: str, v: Any, page: Any = 1, kind: str = "hard", src: str = s) -> None:
        o["checks"].append({"id": id, "label": label, "result": _res(v), "source": src, "page": page, "kind": kind})

    def rv(id: str, label: str, p: Any = 1, src: str = s) -> None:
        ck(id, label, None, p, "review", src)

    cap: Any = None
    lvr: Any = None
    klass = nullish(a.get("equipmentClass"), "primary") if product == "equipment" else "primary"
    upfront_broker = a["brokerFee"]
    amount, months, asset_age = a["amount"], a["months"], a["assetAge"]
    if not commercial:
        ck("PEP-age", "Applicant age≥18", a["age"] >= 18, 3)
        ck("PEP-min", "Minimum NAF including fees:car/caravan$5k;motorbike$3k", amount >= (3000 if product == "motorbike" else 5000))
        ck("PEP-term", "Zero-balloon term12–84months", months >= 12 and months <= 84, 2)
        ck("PEP-endAge", "Asset maximum end age15years", asset_age + months / 12 <= 15)
        ck("PEP-broker", "Combined introducer fee≤$1,990", upfront_broker <= 1990, 2)
        if known:
            caps = PEPPER_DATA["consumerCaps"][g]
            cap = caps.get(product, _UNDEF) if isinstance(product, str) else _UNDEF
            lvr = 120 if g == "C" else 140 if product == "caravan" else 180
            if a["age"] < 21:
                cap = None if cap is None else _jsmin_cap(cap, 40000)
            if a.get("sale") == "private" and cap is not None:
                cap = _jsmin_cap(cap, 55000 if product == "motorbike" else 100000)
            if g == "A":
                rv("PEP-assetPosition", "TierA needs property ownership OR≥$50k savings/shares held3months; verify")
            if a.get("employment") == "self":
                ck("PEP-self", "Self-employed:TierA≥24months;B/C≥12months", a["businessMonths"] >= (24 if g == "A" else 12))
            if a.get("employment") == "casual":
                rv("PEP-casual", "Tier-specific casual tenure and industry continuity must be confirmed")
            if g == "C" and a.get("employment") == "payg":
                ck("PEP-role", "TierC permanent role≥6months,not on probation", a["currentMonths"] >= 6 and a.get("probation") == "no", 2)
            rv("PEP-credit",
               "Tier-specific checkable credit/adverse history must be assessed; adverse includes>$1k default,any default<6m,RHI2<12m,writ/judgment", 2)
            if a.get("pepperLite") == "yes":
                ck("PEP-liteTier", "PepperLite onlyTierA/B", g != "C", 3)
        ck("PEP-bankruptcy", "No current bankruptcy; discharged>2years may be considered", True if a.get("bankruptcy") == "none" else None, 3)
        if a.get("residency") == "other":
            v = nullish(a.get("visaSubclass"), "unknown")
            ck("PEP-visa", "Acceptable visa subclass482/489/491/494; current flyer confirmation needed",
               None if v == "unknown" else (isinstance(v, str) and v in ("482", "489", "491", "494")), 1, "hard", "P3")
            vrm = nullish(a.get("visaRemainingMonths"), 0)
            ck("PEP-visaTerm", "Loan ends≥2months before visa expiry", months <= a.get("visaRemainingMonths") - 2 if vrm > 0 else None, 1, "hard", "P3")
            rv("PEP-visaTier", "Work visa generallyTierC;professionalTierB possible; sponsor/regional conditions and no balloon", 1, "P3")
        else:
            rv("PEP-residency", "Verify residency and current acceptable-visa policy", 1, "P3")
        lite = a.get("pepperLite") == "yes"
        o["fees"] = {
            "establishment": 600 if a.get("sale") == "private" else 499, "monthly": 0 if lite else 8.9, "ppsr": None, "inspection": None,
            "privateSale": None, "annual": None, "discharge": 0 if lite else None, "closing": 0 if lite else 20, "equalisation": None,
            "brokerCap": 1990, "earlyExit": "Not applicable underPepperLite" if lite else "Contract-specific; amount not supplied",
            "default": "Not supplied", "dishonour": "Not supplied",
            "unknown": ("Standard account closing$20 if applicable. Rate/third-party/default charges not supplied; no cost estimate. Lite must "
                        "be selected inSolana and isTierA/B only."),
        }
    else:
        maxterm = 84 if klass == "primary" else 60
        ck("PEP-term", "Zero-balloon maximum term" + js_str(maxterm) + "months; minimum not supplied", months <= maxterm)
        end_max = 8 if klass == "tertiary" else 15
        ck("PEP-endAge", "End asset age≤" + js_str(end_max), asset_age + months / 12 <= end_max)
        if known:
            caps = PEPPER_DATA["commercialCaps"][g]
            cap = caps.get(klass, _UNDEF) if isinstance(klass, str) else _UNDEF
            lvr = 120 if g == "C" else 180 if product == "commercial" else 125
            if a.get("sale") == "private":
                if klass == "tertiary":
                    ck("PEP-private", "Tertiary private sale unavailable", False)
                elif cap is not None:
                    cap = _jsmin_cap(cap, 150000 if klass == "primary" else 100000)
            abn_req = 36 if g == "A" else 24
            ck("PEP-ABN", "ABN minimum" + js_str(abn_req) + "months; continuity exceptions require review",
               a.get("abnMonths") >= abn_req if nullish(a.get("abnMonths"), 0) > 0 else None, 2)
            gst = a.get("gstRegistered")
            if g == "A":
                ck("PEP-GST", "TierA GST≥24months", gst == "yes" and num_or_nan(a.get("gstMonths")) >= 24, 2)
                ck("PEP-property", "TierA real estate in applicant/guarantor name", a.get("housing") == "owner", 2)
            elif g == "B":
                ck("PEP-GST", "TierB GST≥12months", None if gst == "unknown" else (gst == "yes" and num_or_nan(a.get("gstMonths")) >= 12), 2)
                rv("PEP-property", "TierB property ownership or renter20% deposit fast-track; full-doc renter may have no deposit", 2)
            else:
                ck("PEP-occupancy", "TierC renter; no boarders/parents", a.get("housing") == "rent", 2)
                rv("PEP-Cpath",
                   "TierC GST/noGST/tradie pathway:10% deposit and pathway-specific bank statements; continuity rules differ", 2)
            rv("PEP-exposure", "Related-entity aggregate exposure:TierA$499k;B$200k;C$80kGST/$40knoGST; document period limits", 2)
            rv("PEP-checkable",
               "Established good guarantor credit/checkable references required; limited paidtelco/utility defaults<$1k accepted", 2)
        o["fees"] = {
            "establishment": None, "monthly": None, "ppsr": None, "inspection": None, "privateSale": None, "annual": None, "discharge": None,
            "equalisation": None, "brokerCap": None, "earlyExit": "Not supplied in commercial guide", "default": "Not supplied",
            "dishonour": "Not supplied",
            "unknown": ("No commercial rate card or fee schedule supplied. Consumer$499/$600/$8.90/$1,990 fees are not carried into "
                        "commercial lending."),
        }
        rv("PEP-assetClass",
           "Validate asset classification and business usage; exclusions include rideshare,taxis,tinyhomes and listed fixed assets", 3)
        rv("PEP-docPath", "Full-doc versusfast-track; business purpose, financials, bank statements and continuity evidence need review", 2)
    if known:
        if cap is None:
            ck("PEP-category", "Asset class not available for selected tier", False)
        else:
            total = amount + upfront_broker + nullish(o["fees"]["establishment"], 0)
            ck("PEP-cap", "Cash+known fees ≤tier NAF cap" + _cap_str(cap) + "; missing fees require quote",
               False if cap is _UNDEF else total <= cap)
        if lvr is not None:
            ck("PEP-LVR", "Provisional cash/asset LVR≤" + js_str(lvr) + "%; confirm fullyfinancedNAF basis", (100 * amount) / a["assetValue"] <= lvr,
               1, "illustrative")
    else:
        rv("PEP-tier", "Pepper assignsTierA/B/C using fullprofile; do not infer from bureau score")
    rv("PEP-pricing", "Live rate and complete fee schedule needed; no publishedcomparisonrate supplied")
    rv("PEP-evidence", "Currentincome/visa flyers needed;2023 documents used only as flagged evidence", 1, "P4")
    rv("PEP-TMD", "PepperTMD not attached")
    o["comparisonBasis"] = "No interest rate or comparison rate supplied. Pepper options remain unpriced until a verified quote is available."
    h = _hard(o)
    o["failures"] = _count(h, "FAIL")
    o["status"] = _status(o["failures"])
    o["knownPolicyFit"] = _fit_guarded(h)
    o["unresolved"] = _unresolved(o)
    return o


def _match_pepper(a: dict) -> list:
    if a.get("product") == "equipment":
        _match_v1_2({**a, "product": "commercial"})  # result unused in JS (`const x = prior(...)`); kept for its throws
        return [_pepper(a)]
    out = _match_v1_2(a)
    if a.get("product") in ("car", "caravan", "motorbike", "commercial"):
        out.append(_pepper(a))
    return out


# ════════════════════════════════════════════════════════════════════════════
# Layer — Alex Bank pricing excerpt
# ════════════════════════════════════════════════════════════════════════════
SOURCES["AX"] = {
    "file": "User-supplied Alex Bank policy text — 30 September 2026", "page": None, "date": None,
    "title": "Alex Bank score/rate/process and origination tiers; effective date and full policy not supplied",
}
_ALEX_BANDS = [
    {"min": 951, "u": [8.99, 11.99], "s": [7.99, 10.99], "cr": [8.41, 11.42]},
    {"min": 901, "u": [9.49, 13.49], "s": [7.99, 12.24], "cr": [8.41, 12.67]},
    {"min": 851, "u": [10.74, 14.99], "s": [8.99, 13.49], "cr": [9.41, 13.93]},
    {"min": 801, "u": [11.24, 15.99], "s": [8.99, 14.24], "cr": [9.41, 14.68]},
    {"min": 751, "u": [11.24, 16.99], "s": [8.99, 14.99], "cr": [9.41, 15.43]},
    {"min": 701, "u": [12.24, 18.49], "s": [9.99, 16.49], "cr": [10.41, 16.94]},
    {"min": 651, "u": [14.24, 19.99], "s": [9.99, 17.74], "cr": [10.41, 18.2]},
    {"min": 601, "u": [15.74, 21.99], "s": [10.99, 18.99], "cr": [11.42, 19.45]},
]
ALEX_DATA: dict = {
    "source": "AX", "bands": _ALEX_BANDS, "softScoreModel": "Equifax Comprehensive", "hardScoreModel": "Equifax Comprehensive Consumer Only",
    "hardScoreMinimum": 550, "mandatorySoftReport": True, "securedEstablishment": 295,
    "originationTiers": [
        {"min": 2100, "max": 29999.99, "cap": 990}, {"min": 30000, "max": 49999.99, "cap": 1490}, {"min": 50000, "max": 100000, "cap": 1990},
    ],
    "comparisonBasis": ("$30,000 unsecured/secured;60-month example;secured includes$295 establishment;long-term column also carries "
                        "this5-year footnote"),
}


def _alex_band(score: Any) -> dict | None:
    # bands.find(b => score >= b.min)
    s = to_number(score) if not isinstance(score, (int, float)) else score
    return next((b for b in _ALEX_BANDS if s >= b["min"]), None)


def _alex(a: dict) -> dict:
    secured = a.get("product") != "personal"
    o: dict = {
        "lender": "Alex Bank", "product": "Secured personal" if secured else "Unsecured personal", "checks": [], "rate": None,
        "publishedComparison": None, "approvalProbability": None, "approvalExplanation": "Policy fit is not calibrated approval probability.",
        "costs": None, "scope": "User-provided excerpt; complete credit policy, effective date and quotes needed.",
    }

    def ck(id: str, label: str, v: Any, kind: str = "hard") -> None:
        o["checks"].append({"id": id, "label": label, "result": _res(v), "source": "AX", "page": None, "kind": kind})

    def rv(id: str, label: str) -> None:
        ck(id, label, None, "review")

    score = nullish(a.get("alexSoftScore"), 0)
    hard = nullish(a.get("alexHardScore"), 0)
    months, amount = a["months"], a["amount"]
    ck("ALEX-softReport", "Mandatory broker Equifax soft-score report must be uploaded", True if a.get("doc_softReport") == "yes" else None)
    if a.get("doc_softReport") == "no":
        rv("ALEX-missingReport", "Submission blocked until mandatory soft-score report uploaded")
    ck("ALEX-hardScore", "Alex ConsumerOnly hard score≥550;0means not yet run", None if hard == 0 else hard >= 550)
    if score > 0 and score < 600:
        rv("ALEX-lowSoft",
           "Soft score<600:discuss withAlex before submission; high decline risk per supplied text, not a calibrated probability")
    if score == 600:
        rv("ALEX-soft600", "Exactly600 is not in offered-rate table; lender quote required")
    b = _alex_band(score)
    term = 0 if (months >= (12 if secured else 6) and months <= 60) else 1 if (months >= 72 and months <= 84) else None
    ck("ALEX-term", "Documented term " + ("12" if secured else "6") + "–60 or72–84months;61–71needs confirmation",
       True if term is not None else None)
    if b and term is not None:
        r = (b["s"] if secured else b["u"])[term]
        o["rate"] = [r, r]
        cr = b["cr"][term] if secured else b["u"][term]
        o["publishedComparison"] = [cr, cr]
    else:
        rv("ALEX-rateBand", "Soft score/rate band unavailable; do not extrapolate from hard score or other bureau model")
    ck("ALEX-noEnquiries", "No other-institution credit enquiries from soft-score day throughAlex hard-score timestamp",
       True if a.get("alexEnquiries") == "none" else None, "review")
    if a.get("alexEnquiries") == "present":
        rv("ALEX-guaranteeLost", "Intervening enquiry declared:provided rate guarantee condition is not met; lender must requote")
    rv("ALEX-timestamps", "Verify soft report date/time,hard enquiry timestamp and intervening credit-file activity")
    cap = (990 if (amount >= 2100 and amount < 30000) else 1490 if (amount >= 30000 and amount < 50000)
           else 1990 if (amount >= 50000 and amount <= 100000) else None)
    ck("ALEX-origination", "Combined broker/origination within supplied base-amount tier cap" + (" (tier unavailable)" if cap is None else " " + js_str(cap)),
       None if cap is None else a["brokerFee"] <= cap)
    o["fees"] = {
        "establishment": 295 if secured else None, "monthly": None, "ppsr": None, "inspection": None, "privateSale": None, "annual": None,
        "discharge": None, "equalisation": None, "brokerCap": cap, "earlyExit": "Not supplied", "default": "Not supplied",
        "dishonour": "Not supplied",
        "unknown": ("Secured establishment$295 confirmed in supplied excerpt. Unsecured establishment,account fees,security costs and "
                    "conditional charges not supplied. No full repayment or lifetime cost is calculated."),
    }
    o["comparisonBasis"] = ("Supplied comparison footnote:$30,000 loan and5-year term;secured includes$295 establishment. Long-term columns "
                            "retain5-year basis and require clarification. Unsecured table labels the same number as fixed/comparison rate; "
                            "preserved as supplied, not independently verified.")
    rv("ALEX-generalPolicy",
       "Loan limits,age,residency,income,employment,security,serviceability andTMD not supplied; origination tiers are not product loan caps")
    rv("ALEX-quote", "Quote/contract showing total cost must be on file;completefee schedule andeffectivepricingdate needed")
    h = _hard(o)
    o["failures"] = _count(h, "FAIL")
    o["status"] = _status(o["failures"])
    o["knownPolicyFit"] = _fit_unguarded(h)
    o["unresolved"] = _unresolved(o)
    return o


def _match_alex1(a: dict) -> list:
    out = _match_pepper(a)
    if a.get("product") in ("personal", "securedPersonal", "car", "caravan", "motorbike"):
        out.append(_alex(a))
    return out


# ════════════════════════════════════════════════════════════════════════════
# Layer — Alex Bank full supplied policy (section-aware rules)
# ════════════════════════════════════════════════════════════════════════════
SOURCES["AX"]["title"] = (
    "User-supplied Alex Bank pricing plus full personal-loan policy sections1–13 andAppendixA; effective date unverified"
)
ALEX_DATA.update({
    "fees": {"unsecuredEstablishment": 0, "securedEstablishment": 295, "accountKeeping": 0, "latePayment": 0, "earlyPayoutPenalty": 0,
             "additionalRepaymentPenalty": 0},
    "secured": {"minimum": 10000, "maximumBase": 100000, "restrictedMaximumBase": 50000, "LVR": 120, "endAge": 15, "sale": "dealerOnly",
                "use": "privateOnly", "purchaseOnly": True, "negativeEquityMaximum": 5000, "types": ["car", "caravan"],
                "excluded": ["van", "truck", "bus", "motorbike"]},
    "unsecured": {"minimum": 2100, "overallMaximum": 50000, "restrictedMaximum": 25000, "shortPurposeMaximum": 30000,
                  "maximumExistingConsumerDebt": 100000},
    "terms": {"unsecuredMin": 6, "securedMin": 12, "max": 84, "shortPurposeMax": 60},
    "servicing": {"NISMinimum": 100, "DSCRMinimum": 1.05, "mortgageFloor": 7, "mortgageYears": 30, "mortgageActualBuffer": 0.1,
                  "cardFloor": 20, "cardYears": 3, "SACCBuffer": 0.32},
    "incomePercent": {"salary": 100, "spouseSalary": 100, "centrelink": 100, "rental": 80, "childSupport": 100, "superannuation": 0},
    "centrelinkShareMax": 20,
    "bankStatementDays": 90,
    "statementMaxAgeDays": 14,
    "caravanManufacturers": [
        "Active", "Adria", "Adventure", "Adventure Kings", "Aesthetic", "Austar Toy Hauler", "Austrack Campers", "Australian Offroad",
        "Autotrail", "Avan Campers", "Avida", "Bailey Australia", "Black Series Campers & Caravans", "Blue Tongue Campers",
        "Blue Water Campers", "Bushtracker", "Camel", "Cameron", "Camp/o/matic", "Camp-Let", "Caravelair", "Centaur Caravans",
        "Challenge", "Coachman R.V.", "Concept", "Conqueror", "Coromal", "Coronet", "Crusader", "Cub", "Eagle Camper Trailers",
        "Earthcruiser", "EcoTourer", "Emu Campers", "Essential Caravans", "Euro Caravans", "Evolve RV", "Ezy Trail Campers", "Fantasy",
        "Far Horizon", "Franklin", "Frontline Camper Conversion", "Future System", "Galaxy", "Golden Eagle", "Goldfields Campers",
        "Goldstream RV", "Golf Campers & Caravans", "Guardian", "Horizon", "Jawa", "Jayco", "Jurgens", "Kanga Camper Trailers", "Kedron",
        "Kimberly Kampers", "Knaus by Avan", "Kokoda", "La Vista", "Leisure Matters Campers", "Lifestyle Campers", "Little Guy",
        "Lotus Caravans", "Lumberjack Camper Trailers", "Majestic", "Mars Campers", "MDC", "Modcon Campers", "Motek", "Mountain Trail RV",
        "New Age", "Newgen", "North Coast Campers", "Nova Caravans", "Olympic", "On The Move", "Opalite", "Opus", "Outback Campers",
        "Paradise Motor Homes", "Patriot Campers", "Pedigree", "Pioneer Camper Trailers", "Prime Campers", "Provincial", "Regal", "Regent",
        "Retreat", "Rhinomax Off Road Campers", "Royal Flair", "Salute", "Seascape", "Snowy River", "Southern Cross Campers", "Star Vision",
        "Suncamper Camper Conversions", "Sunfider", "Sunliner", "Supreme", "Swagman", "Swift", "Talvor", "Teardrop",
        "The Little Caravan Company", "Titanium", "Track", "Trackabout", "Trakka Conversions",
    ],
})


def alex_assess_liabilities(a: dict) -> dict:
    """M.alexAssessLiabilities"""
    total: Any = 0
    rows = []
    for l in nullish(a.get("alexLiabilities"), []):
        actual = l.get("actual")
        if not is_finite(actual) or actual < 0:
            raise ValueError("Alex liabilities require a nonnegative actual monthly amount.")
        t = l.get("type")
        if t == "mortgage":
            amt = l.get("assessmentAmount")
            if not is_finite(amt) or amt < 0:
                raise ValueError("Mortgage assessment amount required.")
            floor = pmt(amt, 7, 360)
            buffered = actual * (1 if nullish(l.get("fixedMonths"), 0) > a["months"] else 1.1)
            payment = max(buffered, floor)
        elif t == "card" or t == "unsecuredLOC":
            amt = l.get("assessmentAmount")
            if not is_finite(amt) or amt < 0:
                raise ValueError("Lender-confirmed credit liability assessment amount required.")
            payment = pmt(amt, 20, 36)
        elif t == "sacc":
            payment = actual * 1.32
        elif t in ("personal", "car", "lease", "bnpl", "tax", "hecs"):
            payment = actual
        else:
            raise ValueError("Unknown Alex liability type: " + (t if isinstance(t, str) else js_str(t)))
        rows.append({**l, "sensitisedMonthly": payment})
        total += payment
    return {
        "rows": rows,
        "total": total,
        "assumption": ("Credit-card/LOC assessment amount must be confirmed; no automatic balance-versus-limit inference. Fixed mortgage "
                       "exception removes10% actual-payment buffer when fixed duration strictly exceeds proposed term; floor calculation "
                       "still needs lender confirmation."),
    }


_ALEX_LONG = ["vehicle", "recreational", "homeImprovement", "green"]
_ALEX_SHORT = ["debtRefinance", "debtConsolidation", "lifestyle", "medical", "event", "smallPurchase"]
_ALEX_DISALLOWED = ["general", "gambling", "investment", "genericBills", "centrelinkDebt", "taxDebt", "legalBills", "saccBNPL", "thirdParty"]


def _str_in(v: Any, lst: list) -> bool:
    return isinstance(v, str) and v in lst


def _alex_apply(o: dict, a: dict) -> dict:
    secured = o["product"] == "Secured personal"
    soft = nullish(a.get("alexSoftScore"), 0)
    months, amount = a["months"], a["amount"]

    def ck(id: str, label: str, v: Any, section: str, kind: str = "hard") -> None:
        o["checks"].append({"id": id, "label": label, "result": _res(v), "source": "AX", "page": None, "section": section, "kind": kind})

    def rv(id: str, label: str, section: str) -> None:
        ck(id, label, None, section, "review")

    o["checks"] = [c for c in o["checks"] if c["id"] not in ("ALEX-generalPolicy", "ALEX-quote")]
    ck("ALEX-age", "Natural person over18", a["age"] > 18, "2")
    ck("ALEX-single", "Single borrower only; joint applications not accepted", nullish(a.get("applicantCount"), 1) == 1
       and not isinstance(nullish(a.get("applicantCount"), 1), bool), "2")
    ck("ALEX-residency", "Australian citizen/permanent resident residing inAustralia", a.get("residency") in ("citizen", "pr"), "2")
    rv("ALEX-residenceEvidence", "Verify residence inAustralia and identity evidence", "2")
    if a["age"] + months / 12 > 67:
        rv("ALEX-maturity", "Age at maturity>67:repayment explanation required; not an automatic age decline", "2")
    boarding = a.get("alexBoarding")
    if boarding == "yes" or (a.get("housing") == "other" and boarding != "no"):
        board = True if boarding == "yes" else None
    else:
        board = False
    nf = a.get("alexNewFile")
    fresh = True if nf == "yes" else False if nf == "no" else None
    rhi = a.get("alexHas3MonthRHI")
    no_rhi = rhi == "no" and soft > 0 and soft < 800
    rhi_unknown = (soft == 0 or soft < 800) and (not truthy(rhi) or rhi == "unknown")
    if board is True or fresh is True or no_rhi:
        restricted: Any = True
    elif board is None or fresh is None or rhi_unknown:
        restricted = None
    else:
        restricted = False
    o["restrictedBorrower"] = restricted
    rv("ALEX-restrictedEvidence",
       "Restricted if newly created file, boarding, or no facility with ≥3 months RHI and soft score <800; verify profile", "2")
    purpose = nullish(a.get("alexLoanPurpose"), "unknown")
    if secured and a.get("product") in ("car", "caravan"):
        purpose = "vehiclePurchase"
    known_purpose = (purpose == "vehiclePurchase") if secured else (_str_in(purpose, _ALEX_LONG) or _str_in(purpose, _ALEX_SHORT))
    ck("ALEX-purpose", "Declared purpose permitted;secured purchase only",
       False if _str_in(purpose, _ALEX_DISALLOWED) else None if purpose == "unknown" else known_purpose, "4.1/4.4")
    short = _str_in(purpose, _ALEX_SHORT)
    normal_cap = 100000 if secured else 30000 if short else 50000
    lower_cap = 50000 if secured else 25000
    mx = lower_cap if restricted is True else normal_cap
    min_base = 10000 if secured else 2100
    ck("ALEX-baseAmount", "Base loan " + js_str(min_base) + " to" + js_str(mx) + ";fees excluded fromupperexposure",
       False if amount < min_base else None if (restricted is None and amount > lower_cap and amount <= normal_cap) else amount <= mx,
       "4.1/4.2")
    if not secured and short:
        ck("ALEX-purposeTerm", "Selected purpose max60months", months <= 60, "4.1")
    rv("ALEX-multiplePurpose",
       "Multiple-purpose allocations need per-purpose limits; total exposure≤$100k andunsecured≤$50k excludingfees", "4.3")
    allocations = a.get("alexPurposeAllocations")
    if isinstance(allocations, list):
        total: Any = 0
        valid = True
        for x in allocations:
            xa = x.get("amount", _UNDEF) if isinstance(x, dict) else _UNDEF
            total = total + (NaN if xa is _UNDEF else _n0(xa))  # total += x.amount (undefined -> NaN, null -> 0)
            xp = x.get("purpose") if isinstance(x, dict) else None
            limit = 25000 if restricted is True else 30000 if _str_in(xp, _ALEX_SHORT) else 50000
            valid = valid and (is_finite(xa) and xa >= 2100 and xa <= limit and (_str_in(xp, _ALEX_LONG) or _str_in(xp, _ALEX_SHORT)))
        ck("ALEX-allocations", "Each purpose allocation meetsmin/max andsum equalsbasecash", valid and abs(total - amount) < 0.01, "4.3")
    if not secured:
        ck("ALEX-consumerDebt", "Existing total consumer debt≤$100k",
           None if nullish(a.get("alexConsumerDebt"), -1) < 0 else a.get("alexConsumerDebt") <= 100000, "2")
        ck("ALEX-recentLoans", "Inlast60days:no morethan1personal loan or$30k personal lending",
           None if (nullish(a.get("alexRecentPLCount"), -1) < 0 or nullish(a.get("alexRecentPLAmount"), -1) < 0)
           else (a.get("alexRecentPLCount") <= 1 and a.get("alexRecentPLAmount") <= 30000), "2")
    if secured:
        product = a.get("product")
        type_ = "motorbike" if product == "motorbike" else "caravan" if product == "caravan" else nullish(a.get("alexSecurityType"), "unknown")
        ck("ALEX-securityType", "Cars/caravans only;vans,trucks,buses,motorbikes not accepted",
           True if _str_in(type_, ["car", "caravan"]) else None if type_ == "unknown" else False, "3")
        ck("ALEX-privateSale", "Dealership only;private purchases unacceptable", a.get("sale") == "dealer", "3")
        pu = a.get("alexPrivateUse")
        ck("ALEX-securityUse", "Private use only", True if pu == "yes" else False if pu == "no" else None, "3")
        ck("ALEX-licence", "Australian open/provisional licence only", a.get("licence") in ("open", "provisional"), "3")
        ck("ALEX-endAge", "Security age≤15years end ofloan", a["assetAge"] + months / 12 <= 15, "3")
        if nullish(a.get("alexGlassValue"), 0) > 0 and nullish(a.get("alexInvoiceBase"), 0) > 0:
            valuation: Any = min(a.get("alexGlassValue"), a.get("alexInvoiceBase"))
        else:
            valuation = None
        ck("ALEX-LVR", "Base loan≤120% oflower dealerbaseinvoice/Glassvaluation", None if valuation is None else amount <= 1.2 * valuation, "3")
        ck("ALEX-purchaseBalance", "Base loan≤purchaseprice lessdeposit",
           amount <= a.get("alexPurchasePrice") - nullish(a.get("alexDeposit"), 0) if nullish(a.get("alexPurchasePrice"), 0) > 0 else None, "3")
        ck("ALEX-negativeEquity", "Negative equity≤$5k;also120%LVR",
           None if nullish(a.get("alexNegativeEquity"), -1) < 0 else a.get("alexNegativeEquity") <= 5000, "3")
        rv("ALEX-PPSR",
           "NEVDISmanufacture year assumes1Jan;new/demo<12m AND<5000km;no writeoff/stolen/financialinterest;licenceoffencerestrictions", "3")
        rv("ALEX-insurance", "Certificate beforedisbursement:insuredname andeligibleagreed/market/newforoldcover", "3")
        if type_ == "caravan":
            rv("ALEX-caravanGlass", "Manufacturer must be checked againstGlass/AppendixA;manual unmatchednames requirelender review", "AppendixA")
        rv("ALEX-approvalExpiry",
           "Conditional approvalvalid30days;unconditional within30days;reissue requiresunchangedfinancials andfreshstatements", "3")
    ae = a.get("alexEmployment")
    emp = a.get("employment") if (ae == "profile" or not truthy(ae)) else ae
    cm = a["currentMonths"]
    ffy = a.get("alexFullFY")
    if emp == "payg" or emp == "contract":
        emp_ok: Any = cm >= 3
    elif emp == "casual":
        emp_ok = cm >= 6
    elif emp == "self":
        emp_ok = True if ffy == "yes" else False if ffy == "no" else None
    else:
        emp_ok = False
    ck("ALEX-employment", "PAYG/contract≥3m;casual≥6m;self-employed fullfinancialyear;seasonal/retired/unemployed excluded", emp_ok, "5")
    bk = a.get("bankruptcy")
    ck("ALEX-bankruptcy", "No discharged/undischarged bankruptcy orpersonalinsolvency", True if bk == "none" else None if bk == "unknown" else False, "12")
    ci = a.get("alexCreditIssues")
    ck("ALEX-creditInfringements", "No unacceptableunpaid/judgment/summons/seriousinfringement;paidtotal>$500excluded",
       False if ci == "excluded" else True if ci == "clear" else None, "12")
    rv("ALEX-CCR",
       "CCRlast6m:3+ormorethanoneindividualnumberunacceptable;single1/2exception;7–24m3+ormorethan3numbersneedexception", "12")
    ca = a.get("alexCurrentArrears")
    ck("ALEX-currentArrears", "No currentloanarrears orsavings overdraft", False if ca == "yes" else True if ca == "no" else None, "9")
    if nullish(a.get("alexConductEvents"), -1) > 3:
        rv("ALEX-conductException", ">3dishonours/overdraws within3m:exceptionrequired", "9")
    else:
        rv("ALEX-conduct", "Up to3eventsneedstrongprofile,quickrectification andexplanation;verifyallaccounts", "9")
    gp = a.get("alexGamblingNetPct")
    ck("ALEX-gambling", "Regularfrequentgambling>6%netincomeisoutsideappetite",
       None if nullish(gp, -1) < 0 else ((False if a.get("alexRegularGambling") == "yes" else None) if gp > 6 else True), "10")
    co = a.get("alexCollections")
    ck("ALEX-collections", "No recent/ongoingcollections or debt-consolidationpayments", False if co == "yes" else True if co == "no" else None, "10")
    ck("ALEX-SACC", "No morethan2SACC/paydayloans", None if nullish(a.get("alexSACCCount"), -1) < 0 else a.get("alexSACCCount") <= 2, "10")
    rv("ALEX-taxTransactions", "Outstandingtaxrepaymentsexception;abnormallarge transactionsneedexplanation", "10")
    payslips = a.get("alexVerification") == "payslips"
    if payslips:
        ccr = a.get("alexCCRArrears")
        if restricted is None or ccr == "unknown" or not truthy(ccr):
            fe: Any = None
        else:
            fe = (restricted is False and ccr == "no" and (ffy == "yes" if emp == "self" else cm >= 6)
                  and (secured or (a.get("housing") == "owner" and soft >= 750 and nullish(a.get("alexMortgageMonths"), 0) >= 12)))
        ck("ALEX-feedExemption",
           "Paysliproute:nonrestricted,noCCRarears,tenure≥6m/fullFY;unsecuredhomeowner+soft≥750+mortgageserviced≥12m", fe, "11")
        rv("ALEX-payslips",
           "2recentpayslips,latest≤1month,≥3mYTDorallowedcontinuityevidence;livingcostbreakdownstillvalidated", "11")
    else:
        ds = a.get("doc_statements")
        ck("ALEX-statementCoverage", "At least90days via bankstatements.com.au/illion",
           a.get("alexStatementDays") >= 90 if (ds == "yes" and nullish(a.get("alexStatementDays"), 0) > 0) else None, "6/7")
        ck("ALEX-statementFreshness", "Statements noolderthan14days atassessment",
           (a.get("alexStatementAge") <= 14 if nullish(a.get("alexStatementAge"), -1) >= 0 else None) if ds == "yes" else None, "6/7")
    rv("ALEX-incomeTreatment",
       "Salary100%;spouse≤applicantincome;benefits≤20%total;rental80%;childsupport100%;super/privatepension0%;verifytax/NOA/BAS freshness",
       "6/11")
    rv("ALEX-household",
       "Fullhouseholdexpensesforspousalrelationships;verifyproportions/partnerincome;rentminimum$850pluschildcomponent;eligibleboardminimum$650",
       "7")
    rv("ALEX-directorship",
       "Tradingstatus/incomeevidencewhenrequired;exceptions≤25%shareholding,SMSFtrustee,listed/notforprofit", "13")
    o["servicing"] = {
        "status": "PENDING", "NIS": None, "DSCR": None, "thresholds": {"NIS": 100, "DSCR": 1.05},
        "note": ("Detailed sensitised income,fullhouseholdcosts,liabilities andlenderquote must beverified. Prototype surplus is "
                 "notofficialAlexservicing."),
    }
    fees = o["fees"]
    fees["establishment"] = 295 if secured else 0
    fees["monthly"] = 0
    fees["earlyExit"] = "$0 early full payout / additional repayment penalties"
    fees["default"] = "Default interest:N/A;other default charges not supplied"
    fees["dishonour"] = "Not supplied"
    fees["latePayment"] = 0
    fees["unknown"] = ("Knownestablishment" + ("$295" if secured else "$0")
                       + ",accountkeeping$0,latefee$0,earlypayoutpenalty$0. PPSR,othersecurity/discharge/dishonourcosts not itemised;totals omit unknowncharges.")
    if truthy(o["rate"]):
        af = a.get("alexFrequency")
        frequency = 52 if af == "weekly" else 26 if af == "fortnightly" else 12
        n = (months * frequency) / 12
        upfront = fees["establishment"] + a["brokerFee"]
        ff = truthy(a.get("financeFees"))
        principal = amount + (upfront if ff else 0)

        def cost_for(rate: Any) -> dict:
            r = rate / 100 / frequency
            payment = (principal * r) / (1 - math.pow(1 + r, -n))
            sr = (rate + 3) / 100 / frequency
            stress = (principal * sr) / (1 - math.pow(1 + sr, -n))
            total = payment * n + (0 if ff else upfront)
            return {
                "principal": principal, "upfront": upfront, "monthly": (payment * frequency) / 12, "totalPayments": total,
                "interest": payment * n - principal, "totalCost": total - amount, "stressMonthly": (stress * frequency) / 12,
                "frequency": "weekly" if frequency == 52 else "fortnightly" if frequency == 26 else "monthly",
                "periodicPayment": payment, "periodCount": n,
            }

        o["costs"] = [cost_for(rate) for rate in o["rate"]]
        o["costEstimateIncomplete"] = True
    if (a.get("alexDetailedServicing") == "yes" and nullish(a.get("alexSensitisedIncome"), -1) >= 0
            and nullish(a.get("alexSensitisedLiving"), -1) >= 0 and isinstance(a.get("alexLiabilities"), list) and truthy(o.get("costs"))):
        liabilities = alex_assess_liabilities(a)
        expenses = a["alexSensitisedLiving"] + liabilities["total"] + o["costs"][1]["monthly"]
        nis = a["alexSensitisedIncome"] - expenses
        dscr = a["alexSensitisedIncome"] / expenses if expenses > 0 else None
        o["servicing"] = {
            "status": "CALCULATED_UNVERIFIED", "NIS": nis, "DSCR": dscr, "expenses": expenses, "liabilities": liabilities,
            "thresholds": {"NIS": 100, "DSCR": 1.05}, "passesBoth": nis >= 100 and dscr is not None and dscr >= 1.05,
            "note": ("Scenario calculation only; sensitisation,assessmentamounts,fullhouseholdminimums andquote require "
                     "lenderverification."),
        }
        ck("ALEX-NIS", "Scenario NIS≥$100", nis >= 100, "8", "illustrative")
        ck("ALEX-DSCR", "Scenario DSCR≥1.05", None if dscr is None else dscr >= 1.05, "8", "illustrative")
    else:
        rv("ALEX-servicing", "Needcomplete sensitisedliabilityrecords andconfirmedquote forNIS≥$100 ANDDSCR≥1.05", "7/8")
    rv("ALEX-currentTerms",
       "Effectivepolicydate,TMD andcompletequote/contract must beconfirmed;brokeroriginationtierbasisverified", "1/4")
    o["submissionBlocked"] = a.get("doc_softReport") != "yes"
    o["rateGuaranteeState"] = (
        "CONDITIONS_DECLARED_UNVERIFIED"
        if (a.get("doc_softReport") == "yes" and a.get("alexEnquiries") == "none" and soft > 0 and nullish(a.get("alexHardScore"), 0) >= 550)
        else "PENDING_OR_NOT_MET"
    )
    h = _hard(o)
    o["failures"] = _count(h, "FAIL")
    o["status"] = _status(o["failures"])
    o["knownPolicyFit"] = _fit_unguarded(h)
    o["unresolved"] = _unresolved(o)
    return o


def _match_alex2(a: dict) -> list:
    return [(_alex_apply(o, a) if o["lender"] == "Alex Bank" else o) for o in _match_alex1(a)]


# ════════════════════════════════════════════════════════════════════════════
# Layer — Branded Financial Services
# ════════════════════════════════════════════════════════════════════════════
SOURCES["BFS"] = {
    "file": "https://www.brandedfinancial.com.au/userfiles/docs/Product%20Guide%20-%20BFS%20260825%20-%20BROKER.pdf",
    "date": "2026-08-25", "page": 1,
    "title": "Branded Financial Services official broker product guide; verify QuickSell current version",
}
BRANDED_DATA: dict = {
    "scoreModel": "Experian CCR",
    "minimumScores": [960, 800, 600, 550, 400],
    "commercial": [[7.6, 8.05, 8.3, 9.95, 11.3], [7.6, 8.55, 8.55, 10.05, 12.1], [None, 10.05, 10.3, 11.35, 12.9], [None, 10.05, 11.55, 12.3, 13.9]],
    "consumer": [[8.99, 9.09, 9.95, 11.3, 12.3], [8.99, 9.35, 10.15, 11.6, 12.8], [8.99, 10.35, 11.35, 12.25, 13.7], [10.65, 11.85, 12.15, 13.5, 14.4]],
    "fees": {"consumerDealer": 525, "consumerPrivate": 625, "commercialDealer": 575, "commercialPrivate": 675, "ppsr": 6, "monthly": 10,
             "originationCap": 1650},
}
_BFS_TIERS = ["Ultra Prime", "Tier1", "Tier2", "Tier3", "Tier4"]
_BFS_ROWS = ["new/demo", "used2022–2026", "used2017–2021", "used2016 or older"]


def _branded(a: dict) -> dict:
    product = a.get("product")
    comm = product == "commercial"
    score = nullish(a.get("bfsExperianScore"), 0)
    plus_ = a.get("bfsPlus") == "yes"
    deposit = nullish(a.get("bfsDepositPct"), 0)
    tier = next((i for i, x in enumerate(BRANDED_DATA["minimumScores"]) if score >= x), -1) if score > 0 else -1
    months, amount = a["months"], a["amount"]
    o: dict = {
        "lender": "Branded Financial Services", "product": "Commercial vehicle" if comm else "Consumer asset", "checks": [], "rate": None,
        "publishedComparison": None, "costs": None, "approvalProbability": None, "approvalExplanation": "No calibrated lender outcome model.",
        "scope": "Single borrower/guarantor partial policy screen.",
    }

    def ck(id: str, label: str, v: Any, page: Any = 2, kind: str = "hard") -> None:
        o["checks"].append({"id": "BFS-" + id, "label": label, "result": _res(v), "source": "BFS", "page": page, "kind": kind})

    def rv(id: str, label: str, page: Any = 2) -> None:
        ck(id, label, None, page, "review")

    min_score = 550 if (comm and a.get("condition") == "used") else 400
    ck("score", "Experian CCR minimum " + js_str(min_score) + "; other bureau scores cannot substitute", score >= min_score if score > 0 else None, 3)
    bk = a.get("bankruptcy")
    ck("bankruptcy", "No current bankruptcy", True if bk == "none" else None if bk == "unknown" else False if bk == "current" else None, 3)
    tmax = 60 if (plus_ or product == "motorbike") else 84
    ck("term", "Term12–" + js_str(tmax) + "months", months >= 12 and months <= tmax)
    amax = 7 if months > 60 else 15
    ck("assetAge", "Asset age at start≤" + js_str(amax) + "years", a["assetAge"] <= amax)
    cmax = 100000 if plus_ else 150000 if a.get("sale") == "private" else 250000
    ck("amount", "Standard cash amount $5k–" + js_str(cmax) + "; confirm financed fees/exposure", amount >= 5000 and amount <= cmax)
    ck("origination", "Combined entered origination/broker fee≤$1,650", a["brokerFee"] <= 1650, 6)
    if not comm:
        ck("income", "Consumer net monthly income≥$2,318", a["netMonthly"] >= 2318, 3)
        if a.get("employment") == "casual":
            ck("casual", "Casual tenure≥3months", a["currentMonths"] >= 3, 5)
    if tier >= 3 and not plus_:
        ck("deposit", "Tier3/4 minimum20% deposit", deposit >= 20, 1)
    if plus_ and comm and a.get("condition") == "used":
        ck("plusUsed", "BFS Plus commercial used unavailable", False)
    rv("tier", "Score selects a candidate band only; CCR, asset backing, deposit, residency and lender tier confirmation required", 1)
    rv("purpose", "Purchase/business or personal use, ≤4.5T, permitted asset and no excluded refinance/cash raising purpose", 3)
    rv("credit", "Complete CCR/adverse assessment and all borrower/guarantor scores required")
    rv("remote", "Remote/very remote and non-asset-backed deposit checks", 3)
    rv("capacity", "Verify all sensitised expenses, mortgage/card commitments and consumer2.5% income buffer", 5)
    if comm:
        rv("path", "Low-doc:prime throughTier2,ABN/GST≥24m,exposure≤150k; full-doc≥12mABN; newventure<12mABN≤100k", 4)
        rv("business", "Verify business usage, guarantor eligibility and ABN/GST/document path", 4)
    year = nullish(a.get("buildYear"), 0)
    cond = a.get("condition")
    row = 0 if (cond == "new" or cond == "demo") else 1 if year >= 2022 else 2 if year >= 2017 else 3 if year > 0 else None
    if plus_:
        base: Any = 17.65
    elif tier >= 0 and row is not None:
        base = (BRANDED_DATA["commercial"] if comm else BRANDED_DATA["consumer"])[row][tier]
    else:
        base = None
    backing = nullish(a.get("bfsAssetBacked"), "unknown")
    private_load = 0.5 if a.get("sale") == "private" else 0
    loading = private_load + ((1.85 if comm else 1.25) if (not plus_ and tier > 0 and backing == "no") else 0)
    reasons = [
        "Experian CCR " + (js_str(score) if truthy(score) else "not provided"),
        "BFS Plus manually selected" if plus_ else "Candidate " + (_BFS_TIERS[tier] if 0 <= tier < len(_BFS_TIERS) else "unassigned"),
        "Asset pricing row " + ("unknown" if row is None else _BFS_ROWS[row]),
        "Private sale loading " + ("0.50%" if a.get("sale") == "private" else "0%"),
    ]
    if base is not None and not (not plus_ and tier > 0 and backing == "unknown"):
        if plus_:
            o["rate"] = [base - 2 + loading, base + loading]
        elif comm:
            o["rate"] = [base + loading, base + loading + 6]
        else:
            o["rate"] = [base - 2 + loading, base + loading]
        reasons.extend([
            ("Commercial base" if (comm and not plus_) else "Maximum") + " " + to_fixed(base, 2) + "%",
            "Non-asset-backed loading " + to_fixed(loading - private_load, 2) + "%",
            "Margin0–6% requires quote; lower endpoint assumes zero margin" if (comm and not plus_)
            else "Discount0–2% requires quote; lower endpoint is not guaranteed",
        ])
    else:
        rv("pricing", "Rate unavailable:missing Experian/asset backing/year or unavailable Ultra Prime asset band", 1)
    o["ratePrediction"] = {
        "method": "POLICY_RANGE", "confidence": "INDICATIVE_UNCONFIRMED", "reasons": reasons,
        "why": "Lender-specific score, asset band and published adjustments; no bureau-score conversion or approval-probability inference.",
        "source": "BFS", "page": 1,
    }
    private = a.get("sale") == "private"
    o["fees"] = {
        "establishment": (675 if private else 575) if comm else (625 if private else 525), "monthly": 10, "ppsr": 6, "inspection": None,
        "privateSale": 0, "annual": 0, "discharge": None, "closing": None, "equalisation": 0, "brokerCap": 1650,
        "earlyExit": ("$85 administration +35% remaining interest;15% if refinancing with BFS;quote required" if comm
                      else "$70 administration +max(0,$750−$12 per monthly repayment made);other frequencies differ"),
        "default": "Contract required", "dishonour": "Contract required",
        "unknown": ("Inspection, default, collections and discharge costs unconfirmed. Optional variation$60;paper statement$15. Monthly "
                    "account fee basis used."),
    }
    if truthy(o["rate"]):
        o["costs"] = [costs(a, r, {**o["fees"], "inspection": 0}) for r in o["rate"]]
    o["costEstimateIncomplete"] = True
    o["comparisonBasis"] = ("No published comparison rate in guide. Indicative range is a policy scenario, not a personalised quote. Unknown "
                            "charges excluded.")
    h = _hard(o)
    o["failures"] = _count(h, "FAIL")
    o["status"] = _status(o["failures"])
    o["knownPolicyFit"] = _fit_unguarded(h)
    o["unresolved"] = _unresolved(o)
    return o


def _match_bfs(a: dict) -> list:
    out = _match_alex2(a)
    if a.get("product") in ("car", "caravan", "motorbike", "commercial"):
        out.append(_branded(a))
    return out


# ════════════════════════════════════════════════════════════════════════════
# Layer — Pepper consumer standard rate card (P5)
# ════════════════════════════════════════════════════════════════════════════
SOURCES["P5"] = {"file": "Rate Card for Consumer Standard (1).pdf", "date": "2026-09-18", "page": 1,
                 "title": "Pepper consumer standard rates — Unified Loans; consumer only"}
PEPPER_DATA["consumerPricing"] = {
    "source": "P5", "tiers": ["A", "B", "C"], "rows": ["new/demo", "used0–5", "used6–9", "used10+"],
    "car": [[9.24, 10.54, 16.28], [9.64, 10.74, 17.28], [10.28, 12.08, 17.88], [13.28, 14.28, 18.28]],
    "caravan": [[9.64, 11.98, None], [10.98, 12.48, None], [14.98, 15.68, None], [16.98, 17.28, None]],
    "motorbike": [[12.43, 14.03, 17.93], [12.83, 14.63, 19.68], [15.13, 16.13, 20.33], [17.03, 17.73, 21.73]],
    "marine": [[12.43, 14.03, None], [12.83, 14.63, None], [15.13, 16.13, None], [17.03, 17.73, None]],
    "otherGoods": [[12.68, 14.28, None], [13.08, 14.88, None], [15.38, 16.38, None], [17.28, 17.98, None]],
    "longTermLoading": 0.5,
    "maxDiscretionaryDiscount": 2,
}


def _p5_apply(o: dict, a: dict) -> dict:
    product = a.get("product")
    if o["lender"] != "Pepper Money" or product in ("commercial", "equipment"):
        return o
    d = PEPPER_DATA["consumerPricing"]
    t = _index_of(d["tiers"], a.get("pepperTier"))
    row = 0 if a.get("condition") in ("new", "demo") else 1 if a["assetAge"] <= 5 else 2 if a["assetAge"] <= 9 else 3
    table = d.get(product) if isinstance(product, str) else None
    # PARITY NOTE: `d[a.product]` could in theory hit a non-table key; pepper() only runs for car/caravan/motorbike here.
    base = table[row][t] if (t >= 0 and truthy(table)) else None
    load = 0.5 if (a["months"] > 60 and product != "caravan") else 0
    page = 2 if product == "caravan" else 3 if product == "motorbike" else 1
    o["checks"] = [c for c in o["checks"] if c["id"] != "PEP-pricing"]
    o["checks"].append({
        "id": "PEP-consumerRateCard",
        "label": "Consumer standard rate card only; current tier and any discount require lender confirmation",
        "result": "UNKNOWN", "kind": "review", "source": "P5", "page": page,
    })
    if base is not None:
        o["rate"] = [js_round(r * 100) / 100 for r in (base + load - 2, base + load)]
        o["costs"] = [costs(a, r, {**o["fees"], "ppsr": 0, "inspection": 0, "privateSale": 0}) for r in o["rate"]]
        o["costEstimateIncomplete"] = True
    tier = a.get("pepperTier")
    o["ratePrediction"] = {
        "method": "PEPPER_CONSUMER_TIER_TABLE",
        "confidence": "INDICATIVE_UNCONFIRMED" if base is not None else "QUOTE_REQUIRED",
        "reasons": [
            "Manual tier " + ("unassigned" if tier is None else tier if isinstance(tier, str) else js_str(tier)) + " — underwriting assignment unconfirmed",
            "Asset " + (product if isinstance(product, str) else js_str(product)) + "; pricing band " + d["rows"][row],
            "Standard table rate " + ("unavailable" if base is None else to_fixed(base, 2) + "%"),
            "Term " + js_str(a["months"]) + "months: loading " + to_fixed(load, 2) + "%",
            "Up to2% discretionary reduction; lower endpoint is not guaranteed",
            "90%/85%/80% overs headings are commission information, not approval probability or LVR",
        ],
        "why": "Rate comes from consumer tier, asset-age row and documented long-term loading. Commercial pricing cannot use this card.",
        "source": "P5",
        "page": page,
    }
    o["comparisonBasis"] = ("Pepper consumer standard rate card for Unified Loans, effective18September2026. No comparison rate supplied. "
                            "Range includes possible0–2% discretion; tier/discount/currentquote must beconfirmed. Commercial rate remains unavailable.")
    o["unresolved"] = _unresolved(o)
    return o


def _match_p5(a: dict) -> list:
    return [_p5_apply(o, a) for o in _match_bfs(a)]


# ════════════════════════════════════════════════════════════════════════════
# Layer — Pepper commercial / finance-lease rate cards (P6 / P7)
# ════════════════════════════════════════════════════════════════════════════
SOURCES["P6"] = {"file": "Rate Card for Commercial & Mortgage Broker Standard (1).pdf", "date": "2026-09-18", "page": 1,
                 "title": "Pepper finance lease schedule — Unified Loans; separate contract structure"}
SOURCES["P7"] = {"file": "Rate Card for Commercial & Mortgage Broker Standard (2).pdf", "date": "2026-09-18", "page": 1,
                 "title": "Pepper commercial interest rate schedule — Unified Loans"}
PEPPER_DATA["commercialPricing"] = {
    "source": "P7", "leaseSource": "P6", "tiers": ["A", "B", "C"],
    "primary": [[8.29, 11.59, 13.59], [10.19, 11.99, 15.59]],
    "secondary": [[10.04, 11.59, 15.34], [10.34, 11.99, 15.74]],
    "tertiary": [[12.74, 13.84, 15.34], [12.74, 13.84, 15.34]],
    "privateSaleLoading": 0.5, "longTermLoading": 0.5, "brokerageMaximumExGSTPercent": 8,
}


def _match_p7(a: dict) -> list:
    out = _match_p5(a)
    product = a.get("product")
    asset = nullish(a.get("equipmentClass"), "primary") if product == "equipment" else nullish(a.get("pepperCommercialAsset"), "motor")
    lease = a.get("pepperCommercialStructure") == "financeLease"
    if (product == "commercial" and asset != "motor") or (product in ("commercial", "equipment") and lease):
        out = [o for o in out if o["lender"] == "Pepper Money"]
    asset_s = asset if isinstance(asset, str) else js_str(asset)
    tier = a.get("pepperTier")

    def apply(o: dict) -> dict:
        if o["lender"] != "Pepper Money" or product not in ("commercial", "equipment"):
            return o
        source = "P6" if lease else "P7"
        t = _index_of(["A", "B", "C"], tier)
        klass = asset if _str_in(asset, ["secondary", "tertiary"]) else "primary"
        row = 0 if a.get("condition") in ("new", "demo") else (0 if a["assetAge"] <= 3 else 1) if klass == "primary" else 1
        base = PEPPER_DATA["commercialPricing"][klass][row][t] if t >= 0 else None
        private_load = 0.5 if a.get("sale") == "private" else 0
        term_load = 0.5 if (a["months"] > 60 and asset != "caravan") else 0
        page = (2 if asset == "caravan" else 3 if asset == "motorbike" else 4 if (klass == "primary" and product == "equipment")
                else 5 if klass == "secondary" else 6 if klass == "tertiary" else 1)
        o["product"] = ("Finance lease" if lease else "Commercial loan") + " / " + asset_s + " / " + ("Tier" + tier + " scenario" if t >= 0 else "tier unassigned")
        o["checks"] = [c for c in o["checks"] if c["id"] != "PEP-pricing"]

        def ck(id: str, label: str, v: Any, kind: str = "hard") -> None:
            o["checks"].append({"id": "PEP-" + id, "label": label, "result": _res(v), "kind": kind, "source": source, "page": page})

        ck("rateTerm", "Rate schedule minimum12months", a["months"] >= 12)
        ck("commercialPricing", "Commercial/lease rate card applies only to selected structure; quote/fees/tier unconfirmed", None, "review")
        ck("brokerageBasis",
           "Commercial brokerage maximum8% excludingGST; percentage base, financed GST and entered total require lender confirmation", None, "review")
        if asset == "caravan" or asset == "motorbike":
            cap = None if t < 0 else ([150000, 110000, None][t] if asset == "caravan" else [55000, 55000, 40000][t])
            o["checks"] = [c for c in o["checks"] if c["id"] not in ("PEP-cap", "PEP-LVR")]
            if cap is None and t >= 0:
                ck("category", "Selected commercial asset unavailable in tier", False)
            elif cap is not None:
                ck("cap", "Cash+known fees ≤tier NAF cap" + js_str(cap), a["amount"] + a["brokerFee"] <= cap)
            if a.get("sale") == "private":
                ck("privateCategory", "Caravan/motorbike commercial availability specified fordealer only", False)
            lvr = 140 if asset == "caravan" else 120 if tier == "C" else 180
            ck("LVR", "Provisional cash/asset LVR≤" + js_str(lvr) + "%; financed basis required", (100 * a["amount"]) / a["assetValue"] <= lvr,
               "illustrative")
        if base is not None:
            r = js_round((base + private_load + term_load) * 100) / 100
            o["rate"] = [r, r]
            if not lease:
                o["costs"] = [costs(a, rate, {"establishment": 0, "monthly": 0, "ppsr": 0, "inspection": 0, "privateSale": 0}) for rate in o["rate"]]
        if lease:
            o["costs"] = None
            ck("leaseContract",
               "Financelease residual,GST,rentals,fees andfinancingpermission requirecontract; loan amortisation notused", None, "review")
        o["ratePrediction"] = {
            "method": "PEPPER_FINANCE_LEASE_TABLE" if lease else "PEPPER_COMMERCIAL_TIER_TABLE",
            "confidence": "QUOTE_REQUIRED" if base is None else "INDICATIVE_UNCONFIRMED",
            "reasons": [
                "Schedule " + source + "; Unified Loans;effective18September2026",
                "Manual tier " + ("unassigned" if tier is None else tier if isinstance(tier, str) else js_str(tier)) + " requires underwriting confirmation",
                "Asset " + asset_s + "; pricing age " + js_str(a["assetAge"]) + "years",
                "Table rate " + ("unavailable" if base is None else to_fixed(base, 2) + "%"),
                "Private sale loading " + to_fixed(private_load, 2) + "%",
                "Long-term loading " + to_fixed(term_load, 2) + "%;caravans excluded",
                "Brokerage8% is a separate monetary fee cap, not an8% interest loading",
                "No consumer discount applied to commercial/lease rates",
            ],
            "why": ("Selected structure, tier, asset class/age and documented loadings select the rate. Eligibility and full fee schedule "
                    "remain separate."),
            "source": source,
            "page": page,
        }
        o["costEstimateIncomplete"] = True
        o["comparisonBasis"] = ("Commercial/lease card includes rates, not full fees or comparison rates. Commercial loan estimate includes "
                                "known entered brokerage only; unknown lender fees excluded. Lease rentals require residual/GST/contract information.")
        h = _hard(o)
        o["failures"] = _count(h, "FAIL")
        o["status"] = _status(o["failures"])
        o["unresolved"] = _unresolved(o)
        return o

    return [apply(o) for o in out]


# ════════════════════════════════════════════════════════════════════════════
# Layer v2.1.0 — documentation, fee ledger, recommend
# ════════════════════════════════════════════════════════════════════════════
DEFAULT_WEIGHTS: dict = {"fit": 35, "cost": 25, "rate": 15, "fees": 15, "documents": 10}


def category(a: dict) -> str:
    product = a.get("product")
    return ("Commercial loans" if product in ("commercial", "equipment")
            else "Personal loans" if product in ("personal", "securedPersonal") else "Asset loans")


def _documents(o: dict, a: dict) -> list:
    lst: list = []

    def doc(type_: str, label: str, required: Any, source: str, page: Any = 1) -> None:
        v = a.get("doc_" + type_)
        lst.append({
            "type": type_, "label": label, "requirement": "required" if truthy(required) else "conditional",
            "provided": True if v == "yes" else False if v == "no" else None, "source": source, "page": page,
        })

    lender = o["lender"]
    product = a.get("product")
    self_emp = a.get("employment") == "self"
    if lender == "Firstmac":
        doc("id", "Australian open/provisional licence and identity verification", True, "F3")
        doc("income", "Self-employed financial evidence — full checklist required" if self_emp
            else "Payslips/employment evidence — confirm current checklist", True, "F3")
        doc("statements", "Bank statements if current underwriting requires", False, "F3")
        doc("consent", "Signed application/privacy consent", True, "F3")
        private = a.get("sale") == "private"
        doc("asset", "Verimoto report, seller payout, signed private-sale invoice and PPSR" if private
            else "Vehicle invoice/valuation and settlement security documents", True, "F5" if private else "F3")
        doc("insurance", "Comprehensive insurance noting lender interest", True, "F3")
    if lender == "Wisr":
        doc("id", "Green Medicare card + driver licence/passport; NZ additional evidence", True, "W", 18)
        doc("income", "Income verification and applicable employment/self-employed evidence", True, "W", 16)
        doc("consent", "Credit/application consent and customer objectives", True, "W", 18)
        doc("statements", "Bank statements unless eligible exemption; account conduct flags may override", False, "W", 7)
        if product != "personal":
            doc("asset", "Registered roadworthy asset, valuation/PPSR and current odometer", True, "W", 12)
            doc("insurance", "Comprehensive insurance naming Wisr", True, "W", 12)
    if lender == "Liberty":
        commercial = product == "commercial"
        src = "LB" if commercial else "LV" if product == "caravan" else "LC"
        p = 2 if commercial else 1
        doc("id", "Identity and valid licence; commercial guarantor verification", not commercial, src, p)
        doc("consent", "Signed privacy consent and application", True, "LB" if commercial else "LV", p)
        doc("income",
            ("Document-path evidence: full-doc2-year accountant financials; low-doc stated income; replacement loan statement; PAYG2payslips; "
             "startup projections") if commercial
            else "Two most recent personal/business tax returns and associated NOAs" if self_emp else "Two most recent payslips",
            True, src, p)
        doc("statements",
            "90-day statements depending grade/doc path; startup projections+statements" if commercial
            else "3-month transactional statements forB+/B/C; other grades conditional",
            commercial or _str_in(a.get("libertyGrade"), ["B+", "B", "C"]), src, p)
        doc("asset", "Glass retail/trade-average valuation, seller/vehicle details and security evidence", True, src, p)
        if commercial:
            doc("business", "ABN/GST tenure, guarantor/property, business purpose and selected doc-path evidence", True, "LB", 2)
    if lender == "Latitude":
        doc("id", "Identity/AML evidence; asset-specific licence not required", True, "LA")
        doc("income", "ITR/NOA or eligible accountant letter; accountant relationship and date requirements" if self_emp
            else "Qualifying recent payslip/ATO statement or90-day primary-account statements", True, "LI", 2 if self_emp else 1)
        doc("statements",
            "90-day salary-account statements:thin credit24m ORnew customer+boarding+tier≥19; also if used forincome verification",
            a.get("credit24") == "no", "LS")
        doc("consent", "Credit-bureau consent and application/customer details", True, "LR")
        if product != "personal":
            doc("asset", "Private sale:invoice/declaration,vendor statement,registration,payout if applicable; security valuation", True, "LA", 2)
    if lender == "NOW Finance":
        doc("id", "Driver licence/passport and required Digital ID or illion settlement verification", True, "N4", 3)
        doc("income", "Completed tax assessment; NOA/latest BAS and verifiable income" if self_emp
            else "Verified income evidence; confirm current lender checklist", True, "N4", 3)
        doc("statements", "90-day bank statements under older guide; reconcile2026 evidence route", False, "N1", 2)
        doc("consent", "Application/credit consent and loan objectives", True, "N4", 4)
        if product != "personal":
            doc("asset", "Collateral ownership/details, Glass wholesale or lender manual valuation", True, "N2")
    if lender == "Alex Bank":
        doc("softReport", "Mandatory broker Equifax Comprehensive soft-score credit report at application", True, "AX", None)
        doc("id", "Identity, Australian citizenship/PR and residence; secured open/provisional licence", True, "AX", None)
        doc("statements",
            "90-day bankstatements.com.au/illion data, no older than14days at assessment; payslip exemption must be verified",
            a.get("alexVerification") != "payslips", "AX", None)
        doc("income",
            ("Full financial-year personal/business tax returns + individual NOA; eligible BAS bridging if return older than6months" if self_emp
             else "Verified income; eligible no-feed route requires two recent payslips with YTD/continuity evidence"), True, "AX", None)
        if a.get("housing") == "owner":
            doc("homeowner", "Mortgage on credit file or rates payment; otherwise rates notice", True, "AX", None)
        if o["product"] == "Secured personal":
            doc("asset", "Dealer invoice base price + Glass valuation + clean PPSR/NEVDIS; purchase/deposit and equity evidence", True, "AX", None)
            doc("insurance", "Current eligible certificate of insurance in applicant name before disbursement", True, "AX", None)
        doc("quote", "Quote/contract with total cost and rate-guarantee evidence", True, "AX", None)
    if lender == "Branded Financial Services":
        comm = product == "commercial"
        doc("id", "Identity, driver licence and biometrics", True, "BFS", 3)
        doc("income", "Selected low-doc/full-doc/new-venture income evidence" if comm
            else "Recent PAYG payslip/YTD or applicable tax/NOA evidence", True, "BFS", 4 if comm else 5)
        doc("statements", "90-day bank statements; mandatory Plus, otherwise pathway dependent", a.get("bfsPlus") == "yes", "BFS", 4 if comm else 5)
        doc("asset", "Invoice/private-sale agreement, inspection if private and valuation", True, "BFS", 3)
        doc("insurance", "Insurance naming BFS as interested party", True, "BFS", 4 if comm else 5)
        if comm:
            doc("business", "ABN/GST, business-use evidence and selected document-path requirements", True, "BFS", 4)
    if lender == "Pepper Money":
        comm = product in ("commercial", "equipment")
        doc("id", "Identity and visa/sponsor/regional evidence where applicable", True, "P3")
        doc("income",
            "Financials/statement requirements depend fast-track/full-doc pathway" if comm
            else "Most recent ITR/NOA and applicable accountant update" if self_emp
            else "Two recent consecutive payslips/YTD within30days; income-type evidence",
            True, "P2" if comm else "P4", 2 if comm else 2 if self_emp else 1)
        doc("statements",
            "TierC/noGST and selected full-doc evidence; pathway-specific statements" if comm
            else "Centrelink majority or eligible recent payday enquiry requires statements; rental evidence may need3months",
            comm and a.get("pepperTier") == "C", "P2" if comm else "P4", 2)
        doc("asset", "Asset invoice, valuation, business usage/serial/classification where relevant", True, "P2" if comm else "P1", 3 if comm else 1)
        if comm:
            doc("business", "ABN/GST/continuity, property/deposit, related exposure and business purpose", True, "P2", 2)
    return lst


def _is_number(x: Any) -> bool:
    """typeof x === 'number' (NaN/Infinity included)."""
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _fee_ledger(o: dict, a: dict) -> dict:
    f = o["fees"]
    fm = o["lender"] == "Firstmac"
    rows = [
        ("establishment", "Establishment / application", f.get("establishment"), "upfront"),
        ("account", "Account keeping / service", f.get("monthly"), "monthly"),
        ("annual", "Annual administration", f.get("annual"), "annual"),
        ("origination", "Origination fee — entered actual", a.get("brokerFee"), "upfront"),
        ("broker", "Separate broker service fee — entered actual", nullish(a.get("separateBrokerFee"), 0), "upfront"),
        ("ppsr", "PPSR / security registration", None if fm else f.get("ppsr"), "upfront"),
        ("inspection", "Inspection / valuation", None if fm else f.get("inspection"), "upfront"),
        ("privateSale", "Private-sale surcharge", f.get("privateSale"), "upfront"),
        ("equalisation", "Risk equalisation", nullish(f.get("equalisation"), None if o["lender"] == "Liberty" else 0), "upfront"),
        ("discharge", "Discharge administration", nullish(f.get("discharge"), None), "maturity"),
        ("closing", "Account closing", nullish(f.get("closing"), None), "conditional"),
        ("exit", "Early repayment / termination", None, "conditional"),
        ("default", "Default fee", None, "conditional"),
        ("dishonour", "Dishonour fee", None, "conditional"),
    ]
    # PARITY NOTE: in JS a missing fee key (undefined) would give status KNOWN_SCENARIO (`undefined === null` is false) and
    # be dropped from JSON. Every lender's fees object defines the un-guarded keys (establishment, monthly, annual, ppsr,
    # inspection, privateSale), so f.get() returning None only ever stands for an explicit null here.
    ledger = []
    for id_, label, amount, timing in rows:
        item = {"id": id_, "label": label, "amount": amount, "status": "UNKNOWN" if amount is None else "KNOWN_SCENARIO", "timing": timing}
        desc = f.get("earlyExit") if id_ == "exit" else f.get("default") if id_ == "default" else f.get("dishonour") if id_ == "dishonour" else None
        if desc is not None:
            item["description"] = desc
        ledger.append(item)
    months = a["months"]
    total: Any = 0
    for x in ledger:
        if _is_number(x["amount"]):
            tm = x["timing"]
            total = total + x["amount"] * (months if tm == "monthly" else months / 12 if tm == "annual" else 0 if tm == "conditional" else 1)
    return {
        "items": ledger,
        "knownScheduledFees": total,
        "unknownScheduledItems": [x["label"] for x in ledger if x["amount"] is None and x["timing"] != "conditional"],
        "brokerCap": nullish(f.get("brokerCap"), None),
        "note": ("Separate broker/introducer fee is counted once. Combined entered fees are checked conservatively against lender caps. No "
                 "commission or clawback is charged to the borrower. Unknown values are not zero; conditional charges are excluded from "
                 "scheduled total."),
    }


def _lower_score(value: Any, values: list) -> Any:
    if value is None or not is_finite(value):
        return 0
    xs = [v for v in values if is_finite(v)]
    if not xs:
        return 0
    lo, hi = min(xs), max(xs)
    return 100 if hi == lo else (100 * (hi - value)) / (hi - lo)


def _fees_known(o: dict) -> bool:
    # o.rate && o.costs && o.fees.establishment != null && o.fees.monthly != null
    return truthy(o.get("rate")) and truthy(o.get("costs")) and o["fees"].get("establishment") is not None and o["fees"].get("monthly") is not None


def recommend(results: list, a: dict, w: Any = None) -> dict:
    if w is None:
        w = DEFAULT_WEIGHTS
    wd = w if isinstance(w, dict) else {}
    for k in DEFAULT_WEIGHTS:
        v = wd.get(k)
        if not is_finite(v) or v < 0:
            raise ValueError("Ranking weights must be nonnegative.")
    wsum: Any = 0
    for k in js_keys(wd):
        wsum = plus(wsum, wd[k])
    if abs(to_number(wsum) - 100) > 0.001:
        raise ValueError("Ranking weights must total100%.")
    eligible = [o for o in results if o["failures"] == 0]
    cost_values = [o["costs"][1]["totalCost"] for o in eligible if truthy(o.get("costs"))]
    rate_values = [o["rate"][1] for o in eligible if truthy(o.get("rate"))]
    fee_values = [o["feeBreakdown"]["knownScheduledFees"] for o in eligible if _fees_known(o)]
    wkeys = js_keys(wd)
    for o in results:
        required = [d for d in o["documentation"] if d["requirement"] == "required"]
        doc_score = (100 * sum(1 for d in required if d["provided"] is True)) / len(required) if required else 0
        hard = _hard(o)
        pending = [c for c in o["checks"] if c["kind"] == "review" and c["result"] == "UNKNOWN"]
        fit = (100 * _count(hard, "PASS")) / (len(hard) + len(pending)) if hard else 0
        o["productFit"] = js_round(fit)
        c1 = o["costs"][1] if truthy(o.get("costs")) else None
        components = {
            "fit": fit,
            "cost": _lower_score(c1.get("totalCost") if c1 is not None else None, cost_values),
            "rate": _lower_score(o["rate"][1] if o.get("rate") is not None else None, rate_values),
            "fees": _lower_score(o["feeBreakdown"]["knownScheduledFees"], fee_values) if _fees_known(o) else 0,
            "documents": doc_score,
        }
        if o["failures"]:
            score: Any = None
        else:
            acc: Any = 0
            for k in wkeys:
                acc = acc + (wd[k] * components[k]) / 100 if k in components else NaN
            score = js_round(100 * acc) / 100
        o["ranking"] = {
            "weights": dict(wd),
            "components": components,
            "score": score,
            "excluded": o["failures"] > 0,
            "pricingComplete": False,
            "pricingAvailable": truthy(o.get("rate")) and truthy(o.get("costs")),
            "missingPricePenalty": "Unknown price/cost/fee indicators get0 scoring points, never a$0 borrower cost.",
            "basis": ("Relative to nonfailed panel options in this scenario; upper indicative rate and upper lifetime cost. Product fit counts "
                      "pending review items in its denominator. Not a lender quote or approval likelihood."),
        }
        o["approvalFit"] = ("Strong fit on encoded checks; approval unconfirmed" if fit >= 85
                            else "Conditional fit / evidence needed" if fit >= 60 else "Partial fit; key checks pending")
        o["missingDocumentation"] = [d for d in o["documentation"] if d["provided"] is not True]
    ranked = js_sorted(eligible, lambda x, y: _or_num(_sub(y["ranking"]["score"], x["ranking"]["score"]),
                                                       lambda: _total_cost(x) - _total_cost(y)))
    seen: set = set()
    top: list = []
    for o in ranked:
        if o["lender"] in seen:
            continue
        seen.add(o["lender"])
        top.append(o)
        if len(top) == 3:
            break
    priced = [o for o in eligible if truthy(o.get("rate")) and truthy(o.get("costs"))]
    lowest_rate = min(o["rate"][1] for o in priced) if priced else None
    lowest_fees = min(fee_values) if fee_values else None
    for o in results:
        idx = next((i for i, t in enumerate(top) if t is o), -1)
        o["recommendationRank"] = idx + 1 if idx >= 0 else None
        o["badges"] = []
        r1 = o["rate"][1] if o.get("rate") is not None else None
        if lowest_rate is not None and r1 is not None and r1 == lowest_rate:
            o["badges"].append("Lowest upper indicative rate in matched panel")
        if lowest_fees is not None and truthy(o.get("rate")) and truthy(o.get("costs")) and o["feeBreakdown"]["knownScheduledFees"] == lowest_fees:
            o["badges"].append("Lowest known scheduled fees — incomplete quotes")
    return {
        "category": category(a),
        "weights": dict(wd),
        "shortlist": top,
        "eligibleLenderCount": len({o["lender"] for o in eligible}),
        "shortfall": max(0, 3 - len(top)),
        "excluded": [o for o in results if o["failures"] > 0],
        "note": ("Fewer than3 documented eligible lenders available; do not fabricate a third." if len(top) < 3
                 else "Provisional3-lender shortlist; complete evidence and obtain quotes before recommendation."),
    }


def _sub(x: Any, y: Any) -> Any:
    """JS `x - y` where either may be null (-> 0)."""
    return _n0(x) - _n0(y)


def _final_sort(out: list) -> list:
    # Number(x.ranking.excluded) - Number(y.ranking.excluded) || (y.ranking.score ?? -1) - (x.ranking.score ?? -1)
    return js_sorted(out, lambda x, y: _or_num(int(x["ranking"]["excluded"]) - int(y["ranking"]["excluded"]),
                                               lambda: nullish(y["ranking"]["score"], -1) - nullish(x["ranking"]["score"], -1)))


def _match_v2_1(a: dict) -> list:
    sbf = nullish(a.get("separateBrokerFee"), 0)
    bf = a.get("brokerFee", _UNDEF)
    # a.brokerFee + (a.separateBrokerFee ?? 0): undefined + n -> NaN, null + n -> n (validate() then rejects non-numbers)
    combined_fee = (NaN if not isinstance(sbf, str) else "undefined" + sbf) if bf is _UNDEF else plus(bf, sbf)
    combined = {**a, "brokerFee": combined_fee}
    out = _match_p7(combined)
    sbf_positive = to_number(sbf) > 0 if not isinstance(sbf, (dict, list)) else False
    for o in out:
        o["category"] = category(a)
        o["documentation"] = _documents(o, a)
        o["feeBreakdown"] = _fee_ledger(o, a)
        if sbf_positive:
            o["checks"].append({
                "id": "BROKER-separateFee",
                "label": "Separate broker service fee must be permitted, disclosed and checked against applicable total-fee caps",
                "result": "UNKNOWN", "source": "BROKER_SCENARIO", "page": None, "kind": "review",
            })
            o["unresolved"] += 1
    recommend(out, a, nullish(a.get("rankingWeights"), DEFAULT_WEIGHTS))
    return _final_sort(out)


# ════════════════════════════════════════════════════════════════════════════
# Layer v2.2.0 — rate predictions
# ════════════════════════════════════════════════════════════════════════════
def _match_v2_2(a: dict) -> list:
    out = _match_v2_1(a)
    for o in out:
        if o["lender"] == "Alex Bank":
            score = nullish(a.get("alexSoftScore"), 0)
            b = _alex_band(score)
            o["ratePrediction"] = {
                "method": "SCORE_TABLE_LOOKUP",
                "confidence": "INDICATIVE_UNCONFIRMED" if truthy(o.get("rate")) else "QUOTE_REQUIRED",
                "reasons": [
                    "Broker Equifax Comprehensive soft score " + (js_str(score) if truthy(score) else "missing"),
                    "Band " + (js_str(b["min"]) + " and above, bounded by next band" if b else "not mapped"),
                    o["product"] + "; term " + js_str(a["months"]) + "months",
                    "No interpolation between score bands",
                    "Rate guarantee " + js_str(o.get("rateGuaranteeState")),
                    "Hard score≥550 is an eligibility floor; it does not select the rate",
                    "Report upload and enquiry timestamps must be verified",
                ],
                "why": ("Security and term choose the table column; soft score chooses the row. Credit fit and serviceability do not add "
                        "arbitrary pricing margins."),
                "source": "AX",
            }
            if a.get("alexEnquiries") == "present":
                o["ratePrediction"]["referenceRate"] = o["rate"]
                o["rate"] = None
                o["publishedComparison"] = None
                o["costs"] = None
                o["ratePrediction"]["confidence"] = "REQUOTE_REQUIRED"
                o["ratePrediction"]["reasons"].append(
                    "Other-institution enquiry means the supplied rate guarantee cannot be relied upon; old table rate retained only as reference.")
        elif o["lender"] == "Pepper Money" and not truthy(o.get("ratePrediction")):
            o["ratePrediction"] = {
                "method": "TIER_ONLY_NO_RATE_CARD",
                "confidence": "QUOTE_REQUIRED",
                "reasons": [
                    "Tier " + js_str(nullish(a.get("pepperTier"), "unassigned")) + " is a scenario, not lender assignment",
                    "Commercial tier checks ABN/GST, asset position, credit and exposure",
                    "Asset class governs cap, LVR and term",
                    "Supplied guide has no rate-to-tier mapping",
                ],
                "why": "Eligibility tiers alone cannot produce an interest rate. A current lender rate card or quote is needed.",
                "source": "P2" if a.get("product") in ("commercial", "equipment") else "P1",
            }
        elif not truthy(o.get("ratePrediction")):
            has_rate = truthy(o.get("rate"))
            o["ratePrediction"] = {
                "method": "EXISTING_POLICY_RANGE" if has_rate else "NO_PRICING_MAPPING",
                "confidence": "INDICATIVE_UNCONFIRMED" if has_rate else "QUOTE_REQUIRED",
                "reasons": [o["product"], nullish(o.get("comparisonBasis"), "Published pricing scenario; lender confirmation required")],
                "why": "Existing source-specific pricing retained. No calibrated prediction model connected.",
            }
    recommend(out, a, nullish(a.get("rankingWeights"), DEFAULT_WEIGHTS))
    return _final_sort(out)


# ════════════════════════════════════════════════════════════════════════════
# Layer v2.3.0 — additional upfront fees, all known fees financed
# ════════════════════════════════════════════════════════════════════════════
_CAP_RE = re.compile(r"cap([0-9]+)")
_LE_RE = re.compile(r"≤([0-9]+)")


def _regex_num(rx: re.Pattern, label: str) -> Any:
    # Number(label.match(rx)?.[1])  -> NaN when no match
    m = rx.search(label)
    return int(m.group(1)) if m else NaN


def _match_v2_3(inp: dict) -> list:
    other = nullish(inp.get("otherUpfrontFees"), 0)
    if not is_finite(other) or other < 0:
        raise ValueError("Additional upfront fees must be a valid non-negative amount.")
    a = {**inp, "financeFees": True}
    out = _match_v2_2(a)
    for o in out:
        if truthy(o.get("costs")) and other > 0:
            old_costs = o["costs"]

            def adjust(c: dict, idx: int, o: dict = o) -> dict:
                principal = c["principal"] + other
                cf = c.get("frequency")
                frequency = 52 if cf == "weekly" else 26 if cf == "fortnightly" else 12
                n = nullish(c.get("periodCount"), a["months"])
                rate = o["rate"][idx]
                r = rate / 100 / frequency
                rs = (rate + 3) / 100 / frequency
                payment = (principal * r) / (1 - math.pow(1 + r, -n)) if truthy(r) else principal / n
                stress = (principal * rs) / (1 - math.pow(1 + rs, -n))
                old_payment = nullish(c.get("periodicPayment"), None)
                if old_payment is None:
                    old_payment = pmt(c["principal"], rate, a["months"])
                delta = (payment - old_payment) * n
                monthly_delta = ((payment - old_payment) * frequency) / 12
                old_stress = (c["stressMonthly"] * 12) / frequency if truthy(cf) else pmt(c["principal"], rate + 3, a["months"])
                res = {
                    **c,
                    "principal": principal,
                    "upfront": c["upfront"] + other,
                    "monthly": c["monthly"] + monthly_delta,
                    "totalPayments": c["totalPayments"] + delta,
                    "totalCost": c["totalCost"] + delta,
                    "interest": c["interest"] + delta - other,
                    "stressMonthly": c["stressMonthly"] + ((stress - old_stress) * frequency) / 12,
                }
                if truthy(cf):
                    res["periodicPayment"] = payment
                return res

            # o.costs.indexOf(c): costs entries are distinct objects, so the index is the position
            o["costs"] = [adjust(c, next(i for i, x in enumerate(old_costs) if x is c)) for c in old_costs]
        ledger = o["feeBreakdown"]
        ledger["items"].append({
            "id": "otherUpfront", "label": "Additional quoted upfront charges — entered total", "amount": other,
            "status": "KNOWN_SCENARIO", "timing": "upfront",
        })
        ledger["knownScheduledFees"] += other
        upfront_sum: Any = 0
        for x in ledger["items"]:
            if x["timing"] == "upfront" and _is_number(x["amount"]):
                upfront_sum = upfront_sum + x["amount"]
        c1 = o["costs"][1] if truthy(o.get("costs")) else None
        o["financing"] = {
            "cashRequired": a["amount"],
            "knownFinancedUpfrontFees": nullish(c1.get("upfront") if c1 is not None else None, upfront_sum),
            "totalFinancedAmount": nullish(c1.get("principal") if c1 is not None else None, a["amount"] + upfront_sum),
            "otherQuotedUpfrontFees": other,
            "financeFees": True,
            "complete": False,
            "unknownScheduledItems": ledger["unknownScheduledItems"],
            "note": ("All known upfront charges and entered origination/broker fees are financed once. Account fees remain scheduled "
                     "repayments; future fees are not prepaid. Unknown charges require a complete quote. Lender NAF/LVR/exposure approval "
                     "is unconfirmed."),
        }
        if o["lender"] == "Pepper Money" and truthy(o.get("costs")):
            principal = o["costs"][1]["principal"]
            cap = next((c for c in o["checks"] if c["id"] == "PEP-cap"), None)
            if cap:
                mx = _regex_num(_CAP_RE, cap["label"])
                if truthy(mx):
                    cap["result"] = "PASS" if principal <= mx else "FAIL"
            lvr = next((c for c in o["checks"] if c["id"] == "PEP-LVR"), None)
            if lvr:
                mx = _regex_num(_LE_RE, lvr["label"])
                if truthy(mx):
                    lvr["result"] = "PASS" if (100 * principal) / a["assetValue"] <= mx else "FAIL"
                    lvr["kind"] = "hard"
                    lvr["label"] = "Total financed amount / asset value≤" + js_str(mx) + "%; valuation requires verification"
        if other > 0:
            o["checks"].append({
                "id": "FINANCED-feeCaps",
                "label": "Additional upfront charges must be permitted and included in lender NAF/LVR/exposure checks",
                "result": "UNKNOWN", "kind": "review", "source": "BROKER_SCENARIO", "page": None,
            })
        h = _hard(o)
        o["failures"] = _count(h, "FAIL")
        o["status"] = _status(o["failures"])
        o["knownPolicyFit"] = _fit_guarded(h)
        o["unresolved"] = _unresolved(o)
    recommend(out, a, nullish(a.get("rankingWeights"), DEFAULT_WEIGHTS))
    return _final_sort(out)


def match(scenario: dict) -> list[dict]:
    """LenderMetrix.match after every layered patch (v2.3.0)."""
    return _match_v2_3(scenario)


version = "2.3.0"  # M.version after the final patch
as_of = "2026-09-30"
asOf = as_of

LM = SimpleNamespace(
    version=version,
    as_of=as_of,
    asOf=as_of,
    SOURCES=SOURCES,
    POSTCODES=POSTCODES,
    FM_RATES=FM_RATES,
    PL_BANDS=PL_BANDS,
    SV_RATES=SV_RATES,
    match=match,
    pmt=pmt,
    costs=costs,
    excluded=excluded,
    additionalData=ADDITIONAL_DATA,
    nowData=NOW_DATA,
    pepperData=PEPPER_DATA,
    alexData=ALEX_DATA,
    alexAssessLiabilities=alex_assess_liabilities,
    brandedData=BRANDED_DATA,
    recommend=recommend,
    category=category,
    defaultWeights=DEFAULT_WEIGHTS,
)

__all__ = ["match", "LM", "version", "as_of", "SOURCES", "DEFAULT_WEIGHTS", "recommend", "category", "pmt", "costs", "excluded"]
