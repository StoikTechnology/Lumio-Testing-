"""
AION SECTION MAPPING — customer journey → Aion (Anika workplace)
─────────────────────────────────────────────────────────────────────────────
The only implementation (the browser copy, integrations/aion/mapping.ts, was retired). Pure functions.

  SECTION_BY_SCREEN   which Aion sections a journey screen completes
  build_section(key, state, assessment, now)  → { key, schemaVersion, data }
  build_all_sections(state, assessment, now)  → every section that has data

Money: AUD dollars as numbers (max 2 dp). Dates: ISO-8601. Phones: E.164 (+61…).
`assessment` is the dict produced by run_assessment (camelCase, same shape as JS).
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import datetime
from typing import Any

from app.engine.dates import as_date, to_iso
from app.engine.js import (
    find,
    get,
    includes,
    is_finite,
    js_entries,
    js_keys,
    js_round,
    js_str,
    nullish,
    parse_int,
    to_number,
    truthy,
)
from app.engine.reference import BUSINESS_PURPOSES, CONSENT_DOCUMENTS, DECLARATIONS, DOCUMENTS_DECLARATION, INCOME_TYPES, product_by_id

from ._compat import UNDEF, clean, digits_only, js_slice, js_trim, parse_float_js, prop, strict_eq, strip_money

AION_SCHEMA_VERSION = "2026-10.1"

# Journey screen id → Aion section keys it completes.
SECTION_BY_SCREEN: dict[str, list[str]] = {
    "loanuse": ["application"],
    "eligibility": ["application"],
    "product": ["application"],
    "loandetails": ["loan"],
    "business": ["business"],
    "directors": ["directors"],
    "financials": ["businessFinancials"],
    "businessal": ["businessAssetsLiabilities"],
    "profile": ["applicant.personal", "applicant.employment", "household"],
    "income": ["applicant.income"],
    "assets": ["applicant.assets"],
    "liabilities": ["applicant.liabilities"],
    "expenses": ["applicant.expenses"],
    "privacy": ["consents"],
    "digitalsecurity": ["loan"],  # the pledge, its valuation and whose name each account is in
    "summary": ["assessment"],
    "lenders": ["assessment"],
    "documentsupload": ["documents"],
    "connectbanks": ["bankStatements"],
}

SECTION_LABEL: dict[str, str] = {
    "application": "Application & product",
    "loan": "Loan & security",
    "business": "Business entity",
    "directors": "Directors & guarantors",
    "businessFinancials": "Business financials",
    "businessAssetsLiabilities": "Business assets & liabilities",
    "applicant.personal": "Personal information",
    "applicant.employment": "Employment",
    "household": "Household, partner & joint applicant",
    "applicant.income": "Income",
    "applicant.assets": "Assets",
    "applicant.liabilities": "Liabilities",
    "applicant.expenses": "Living expenses",
    "consents": "Privacy & credit consent",
    "creditFile": "Credit file",
    "assessment": "Anika assessment & lender selection",
    "documents": "Documents",
    "bankStatements": "Bank statements",
}


# ── helpers ──────────────────────────────────────────────────────────────────
def n(v: Any) -> float | None:
    if v is None or (isinstance(v, str) and v == ""):
        return None
    x = float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else parse_float_js(strip_money(js_str(v)))
    return js_round(x * 100) / 100 if is_finite(x) else None


def _tpl(obj: dict, key: str) -> str:
    """`${obj.key}` — a missing property prints as "undefined"."""
    return js_str(obj[key]) if key in obj else "undefined"


def iso(d: Any) -> str | None:
    """Calendar date (YYYY-MM-DD) in the applicant's local time — never shifted by UTC conversion."""
    if not truthy(d):
        return None
    if isinstance(d, str) and re.match(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", d):
        return d[:10]
    # PARITY NOTE: JS falls back to `new Date(d)`, whose parsing of non-ISO strings ("May 3 1990")
    # is engine-specific; here only ISO-8601 strings, epoch-ms numbers and datetimes are understood.
    if isinstance(d, bool):
        d = 1 if d else 0
    try:
        x = as_date(d)
    except (ValueError, OverflowError):
        x = None
    if x is None:
        return None
    return f"{x.year}-{x.month:02d}-{x.day:02d}"


def to_e164(v: Any) -> str | None:
    """AU phone → E.164. Accepts 412345678, 0412345678, +61412345678, landlines 0731234567, 1300/1800/13."""
    d = digits_only(js_str(v) if truthy(v) else "")
    if not d:
        return None
    if re.fullmatch(r"1[38]00[0-9]{6}", d) or re.fullmatch(r"13[0-9]{4}", d):
        return d  # national-only numbers
    if d.startswith("61"):
        return f"+{d}"
    if d.startswith("0"):
        return f"+61{d[1:]}"
    if len(d) == 9:
        return f"+61{d}"
    return f"+{d}"


def _int_or_0(v: Any) -> int:
    x = parse_int(v, 10)
    return x if truthy(x) else 0


def months(y: Any, m: Any) -> int | None:
    if y == "" and isinstance(y, str) and m == "" and isinstance(m, str):
        return None
    return _int_or_0(y) * 12 + min(11, _int_or_0(m))


PERIOD = {"weekly": 52, "fortnightly": 26, "monthly": 12, "annually": 1, "quarterly": 4}


def _trim_or_none(v: Any) -> str | None:
    """v?.trim() || null"""
    if v is None:
        return None
    if not isinstance(v, str):
        raise TypeError("v.trim is not a function")
    return js_trim(v) or None


def _or_none(v: Any) -> Any:
    """v || null"""
    return v if truthy(v) else None


def _round_dp(x: Any, f: int) -> float:
    return js_round(to_number(x) * f) / f


def _hem_source(a: dict) -> Any:
    return nullish(a.get("best"), get(a, "results", 0))


# ── section builders ─────────────────────────────────────────────────────────
def _application(state: dict, a: dict | None, now: datetime) -> dict:
    p = product_by_id(state.get("loanType"))
    return {
        "channel": "lumio-web",
        "loanUse": state.get("loanUse"),  # personal | business
        "creditType": "commercial" if state.get("loanUse") == "business" else "consumer-regulated",
        "product": {"code": p["id"], "name": p.get("title"), "kind": p.get("kind"), "lenderMatrixProduct": nullish(p.get("matrixProduct"), None)},
        "eligibilityConfirmed": state.get("checkedEligibility") if truthy(state.get("checkedEligibility")) else [],
        "jointApplication": truthy(state.get("jointApplicant")),
        "anikaPolicyVersion": nullish(get(a, "policyVersion"), None),
    }


def _private_seller(state: dict) -> dict | None:
    s = state.get("privateSeller")
    if not isinstance(s, dict) or not any(truthy(s.get(k)) for k in ("fullName", "phone", "email")):
        return None
    return {"fullName": nullish(s.get("fullName"), None), "phone": nullish(s.get("phone"), None), "email": nullish(s.get("email"), None)}


def _dealer(state: dict) -> dict | None:
    d = state.get("dealer")
    if not isinstance(d, dict) or not any(truthy(d.get(k)) for k in ("name", "salesperson", "phone", "email")):
        return None
    return {"name": nullish(d.get("name"), None),
            "salesperson": {"name": nullish(d.get("salesperson"), None), "phone": nullish(d.get("phone"), None), "email": nullish(d.get("email"), None)}}


def _loan(state: dict, a: dict, now: datetime) -> dict:
    L = a["profile"]["loan"]
    v = L.get("vehicle")
    trade_in = state.get("tradeInVehicle") if truthy(state.get("tradeIn")) else None

    business_purpose = None
    if truthy(L.get("isBusiness")):
        bp = find(BUSINESS_PURPOSES, lambda x: strict_eq(x.get("id"), state.get("businessPurpose")))
        business_purpose = nullish(get(bp, "title"), None)

    security = None
    if truthy(L.get("secured")):
        if truthy(v):
            ppsr = v.get("ppsr")
            asset: dict = {
                "year": nullish(v.get("year"), None), "make": nullish(v.get("make"), None), "model": nullish(v.get("model"), None),
                "badge": nullish(v.get("badge"), None), "series": nullish(v.get("series"), None),
                "body": nullish(v.get("body"), None), "fuel": nullish(v.get("fuel"), None),
                "transmission": nullish(v.get("transmission"), None), "drive": nullish(v.get("drive"), None),
                "vin": nullish(v.get("vin"), None),
                "registration": {
                    "plate": v.get("plate"), "state": v.get("regoState"),
                    "status": nullish(v.get("regoStatus"), None), "expiry": nullish(v.get("regoExpiry"), None),
                } if truthy(v.get("plate")) else None,
                "odometerKm": n(v.get("odometer")), "dataSource": nullish(v.get("source"), None), "providerId": nullish(v.get("id"), None),
                "ppsr": {
                    "searchNumber": ppsr.get("searchNumber"), "encumbered": truthy(ppsr.get("encumbered")),
                    "writtenOff": truthy(ppsr.get("writtenOff")), "stolen": truthy(ppsr.get("stolen")),
                } if truthy(ppsr) else None,
            }
        else:
            asset = {"status": "still-browsing" if state.get("vehicleFound") is False else "not-provided"}
        security = {
            "type": L.get("securityAssetType"),
            "condition": L.get("vehicleCondition"),
            "powertrain": L.get("vehiclePowertrain"),
            "purchaseFrom": L.get("purchaseType"),  # dealer | private
            # Private sale: who is selling, so the lender can confirm the sale, ownership and any payout.
            "seller": _private_seller(state) if L.get("purchaseType") == "private" else None,
            # Dealer sale: the dealership and the salesperson, for the paperwork and settlement.
            "dealer": _dealer(state) if L.get("purchaseType") == "dealer" else None,
            "equipmentClass": L.get("equipmentClass"),
            "gstIncluded": L.get("gstOnPurchase") if truthy(L.get("isBusiness")) else None,
            "asset": asset,
        }

    if state.get("securityType") == "digital" and isinstance(state.get("digitalCollateral"), dict):
        dc = state["digitalCollateral"]
        # Pledged digital currency (app/engine/collateral.py summary): verified holdings, prices and the LVR.
        security = {
            "type": "digital_currency",
            "condition": None, "purchaseFrom": None, "equipmentClass": None, "gstIncluded": None, "asset": None,
            "digitalCurrency": {
                "status": dc.get("status"),
                "pledgedValueAud": dc.get("pledgedValueAud"),
                "borrowingLimitAud": dc.get("borrowingLimitAud"),
                "lvr": dc.get("lvr"),
                "lines": dc.get("lines") or [],
                "marginCall": dc.get("marginCall"),
                "sale": dc.get("sale"),
                "declarationAccepted": dc.get("declarationAccepted"),
                # Is each account in the applicant's name? sources[].ownership / holderName; true while our team still checks one.
                "ownershipPending": bool(dc.get("ownershipPending")),
                "sources": dc.get("sources") or [],
            },
        }

    return {
        "amountRequested": n(L.get("price")),
        "deposit": n(L.get("deposit")),
        "amountToFinance": n(L.get("amount")),
        "termMonths": L.get("termMonths"),
        "repaymentFrequency": "weekly",
        "balloon": {"percent": L.get("balloonPct"), "amount": n(L.get("balloon"))} if truthy(L.get("balloonPct")) else None,
        "purpose": {"code": L.get("purpose"), "description": L.get("purposeLabel"), "businessPurpose": business_purpose},
        "security": security,
        "tradeIn": {
            "year": get(trade_in, "year"), "make": get(trade_in, "make"), "model": get(trade_in, "model"),
            "vin": get(trade_in, "vin"), "odometerKm": n(get(trade_in, "odometer")),
        } if truthy(trade_in) else None,
    }


def _applicant_personal(state: dict, a: dict, now: datetime) -> dict:
    ap = a["profile"]["applicant"]
    email = state.get("email")
    if email is not None and not isinstance(email, str):
        raise TypeError("state.email.trim is not a function")
    ages = []
    for x in state.get("dependantAges") if truthy(state.get("dependantAges")) else []:
        num = to_number(x)
        if is_finite(num):
            ages.append(num)

    addresses = [x for x in (state.get("addresses") if truthy(state.get("addresses")) else []) if truthy(x.get("address"))]

    def addr(x: dict, i: int) -> dict:
        parts = x.get("parts")
        return {
            "type": "current" if i == 0 else "previous",
            "formatted": x.get("address"),
            "unit": _or_none(get(parts, "unit")), "street": _or_none(get(parts, "street")), "suburb": _or_none(get(parts, "suburb")),
            "state": _or_none(get(parts, "state")), "postcode": _or_none(get(parts, "postcode")), "country": "AU",
            "placeId": _or_none(get(parts, "placeId")),
            "monthsAtAddress": months(nullish(x.get("years"), ""), nullish(x.get("months"), "")),
            "residentialStatus": state.get("livingStatus") if i == 0 else _or_none(x.get("status")),
        }

    return {
        "role": "primary",
        "title": None,
        "firstName": _trim_or_none(state.get("firstName")),
        # First, middle, last as on their ID and credit file; noMiddleName is their "I don't have a middle name" tick.
        "middleName": None if state.get("noMiddleName") is True else _trim_or_none(state.get("middleName")),
        "noMiddleName": state.get("noMiddleName") is True,
        "lastName": _trim_or_none(state.get("lastName")),
        "dateOfBirth": iso(state.get("dob")),
        "mobile": to_e164(state.get("mobile")),
        "email": (js_trim(email).lower() or None) if email is not None else None,
        "residency": {"status": state.get("residency"), "visaSubclass": None, "visaExpiry": iso(state.get("visaExpiry"))},
        "relationshipStatus": state.get("relationshipStatus"),
        "dependants": {"count": ap.get("dependants"), "ages": ages},
        "addresses": [addr(x, i) for i, x in enumerate(addresses)],
    }


def _applicant_employment(state: dict, a: Any = None, now: Any = None) -> dict:
    types = [t for t in (state.get("employmentTypes") if truthy(state.get("employmentTypes")) else []) if truthy(t)]
    employments = []
    for t in types:
        hist = prop(state.get("empHistory"), t)
        for i, e in enumerate(hist if truthy(hist) else []):
            employments.append({
                "type": t, "current": i == 0,
                "employerName": _trim_or_none(e.get("employer")),
                "employerPhone": to_e164(e.get("phone")),
                "occupation": _trim_or_none(e.get("role")),
                "monthsInRole": months(nullish(e.get("years"), ""), nullish(e.get("months"), "")),
            })
    return {"employments": employments}


def _household(state: dict, a: dict, now: datetime) -> dict:
    ex = a["profile"]["expenses"]
    pt = state.get("partner") if truthy(state.get("partner")) else {}
    j = state.get("joint") if truthy(state.get("joint")) else {}
    token = j.get("token")
    return {
        "partnerIncomeSupport": nullish(state.get("partnerSupport"), None),
        "partner": {
            "firstName": _or_none(pt.get("firstName")), "lastName": _or_none(pt.get("lastName")),
            "mobile": to_e164(pt.get("mobile")), "email": _or_none(pt.get("email")),
            "income": {"amount": n(pt.get("income")), "frequency": _or_none(pt.get("frequency")), "annual": nullish(get(ex, "partner", "annual"), None)},
            "isBorrower": False,
        } if truthy(state.get("partnerSupport")) else None,
        "expenseSharePercent": ex.get("sharePct"),
        "expenseShareBasis": ex.get("shareBasis"),
        "jointApplicant": {
            # Identity + status only. Their profile is sent from their private portal.
            "name": _or_none(j.get("name")), "mobile": to_e164(j.get("mobile")), "email": _or_none(j.get("email")),
            "sameAddressConfirmed": truthy(j.get("sameAddress")),
            "inviteRef": f"inv_{js_slice(token, 0, 8)}" if truthy(token) else None,
            "profileStatus": nullish(get(j, "invite", "status"), "invited" if truthy(token) else "not_sent"),
        } if truthy(state.get("jointApplicant")) else None,
    }


def _applicant_income(state: dict, a: dict, now: datetime) -> dict:
    inc = a["income"]

    def source(t: Any) -> dict:
        e = prop(state.get("incomeEntries"), t)
        e = e if truthy(e) else {}
        amount = n(e.get("amount"))
        freq = e.get("frequency")
        label = nullish(get(find(INCOME_TYPES, lambda x: strict_eq(x.get("id"), t)), "label"), t)
        annual = None
        if amount is not None and truthy(freq):
            # PARITY NOTE: JS looks PERIOD[freq] up through the prototype chain, so freq "constructor"
            # gives NaN (→ null); unknown frequencies here (as in JS for any other string) use ×1.
            annual = js_round(amount * nullish(PERIOD.get(freq) if isinstance(freq, str) else None, 1))
        return {"type": t, "label": label, "grossAmount": amount, "frequency": _or_none(freq), "annualGross": annual}

    return {
        "sources": [source(t) for t in (state.get("incomeTypes") if truthy(state.get("incomeTypes")) else [])],
        "declaredAnnual": n(a["profile"]["income"].get("declaredAnnual")),
        "verification": {
            "status": inc.get("status"),  # unverified | verified | variance | mismatch
            "payslipAnnualised": n(inc.get("payslipAnnual")), "ytdAnnualised": n(inc.get("ytdAnnual")),
            "assessedAnnual": n(inc.get("assessedAnnual")), "variancePercent": nullish(inc.get("variancePct"), None),
            "payslipsExtracted": nullish(inc.get("count"), 0), "method": "anika-payslip-extraction",
        },
    }


def _applicant_assets(state: dict, a: Any = None, now: Any = None) -> dict:
    out: list[dict] = []
    for typ, d in js_entries(state.get("assetsData") if truthy(state.get("assetsData")) else {}):
        if not truthy(prop(state.get("assets"), typ)):
            continue
        items = d.get("items")
        for iid, it in js_entries(items if truthy(items) else {}):
            out.append(clean({
                "id": f"{typ}-{iid}", "type": typ,
                "description": it.get("description") if truthy(it.get("description")) else
                (it.get("propertyType") if truthy(it.get("propertyType")) else _or_none(it.get("institution"))),
                "value": n(nullish(it.get("marketValue"), it.get("currentValue"), it.get("balance"))),
                "propertyUse": it.get("propertyType") if truthy(it.get("propertyType")) else UNDEF,
                "financeAttached": {
                    "lender": _or_none(it.get("lender")), "balance": n(it.get("currentBalance")), "monthlyRepayment": n(it.get("monthlyRepayment")),
                } if truthy(it.get("financeEnabled")) else UNDEF,
            }))
    total: float = 0
    for x in out:
        val = x.get("value")
        total = total + (val if truthy(val) else 0)
    return {"assets": out, "totalValue": total}


def _applicant_liabilities(state: dict, a: dict, now: datetime) -> dict:
    return {
        "liabilities": [{
            "id": f"{_tpl(li, 'type')}-{i + 1}", "type": li.get("type"), "lender": li.get("lender"),
            "balance": n(li.get("balance")), "limit": n(li.get("limit")),
            "monthlyRepayment": n(li.get("monthly")), "interestRate": n(li.get("rate")), "toBeRefinanced": truthy(li.get("consolidate")),
        } for i, li in enumerate(a["profile"]["liabilities"])],
    }


def _applicant_expenses(state: dict, a: dict, now: datetime) -> dict:
    ex = a["profile"]["expenses"]
    hem = get(_hem_source(a), "svc", "hem") if truthy(a.get("headline")) else None
    return {
        "frequency": "monthly",
        "categories": {k: n(v) for k, v in js_entries(state.get("expenses") if truthy(state.get("expenses")) else {})},
        "householdMonthly": n(ex.get("householdMonthly")),
        "applicantShareMonthly": n(ex.get("declaredMonthly")),
        "sharePercent": ex.get("sharePct"),
        "rent": {"monthly": n(ex.get("rentMonthly")), "sole": nullish(get(state, "rent", "sole"), None)} if truthy(ex.get("isRenter")) else None,
        "hemBenchmarkMonthly": n(hem),
    }


def _consents(state: dict, _a: Any, now: datetime) -> dict:
    decl = list(DECLARATIONS)
    checked = state.get("checkedConsents") if truthy(state.get("checkedConsents")) else []
    return {
        "declarations": [{"id": f"decl-{i + 1}", "text": text, "accepted": includes(checked, i)} for i, text in enumerate(decl)],
        "privacyCollectionNotice": True,
        "creditCheckConsent": includes(checked, 1),  # "authorise … soft credit enquiry"
        # The full documents (linked on the Privacy and consent screen) and the version the customer accepted.
        "documents": [{"id": d["id"], "title": d["title"], "version": d["version"], "accepted": includes(checked, DOCUMENTS_DECLARATION)}
                      for d in CONSENT_DOCUMENTS],
        "electronicCommunications": True,
        "disclaimerVersion": "repayment-disclosure-2026-10",
        "capturedAt": to_iso(now),
    }


def _assessment(state: dict, a: dict, now: datetime) -> dict:
    top = (a.get("cards") if truthy(a.get("cards")) else [])[:3]
    pricing = a.get("pricing")
    rec = a["recommendation"]
    biz = a.get("business")
    if truthy(biz):
        svc = {"model": "dscr", **(pick_svc(biz.get("svc")) or {})}
    else:
        svc = pick_svc(get(_hem_source(a), "svc"))
    doc_path = get(biz, "svc", "docPath")

    def match(c: dict, i: int) -> dict:
        lk = c.get("likelihood")
        return {
            "rank": i + 1, "lenderId": c.get("id"), "lender": c.get("name"), "product": c.get("product"),
            "estimatedRate": c.get("rateNum"), "comparisonRate": c.get("compNum"), "weeklyRepayment": n(c.get("weekly")), "termMonths": c.get("term"),
            "amountFinanced": n(c.get("principal")), "brokerage": n(c.get("brokerageNum")),
            "approvalLikelihood": {"band": lk.get("band"), "estimatePercent": lk.get("pct"), "calibrated": False} if truthy(lk) else None,
            "policyFit": c.get("approval"),
        }

    review = state.get("reviewRequested")
    return {
        "engine": {"policyVersion": a.get("policyVersion"), "ratePolicy": nullish(get(pricing, "version"), None), "ranAt": a.get("ranAt")},
        # The customer asked a broker to review the application (Anika's no match panel).
        "brokerReviewRequested": {"at": review.get("at"), "screen": review.get("screen"), "reason": review.get("reason")}
        if isinstance(review, dict) else None,
        "riskGrade": {
            "grade": pricing["grade"].get("id"), "label": pricing["grade"].get("label"),
            "points": pricing.get("total"), "completeness": pricing.get("completeness"),
        } if truthy(pricing) else None,
        "recommendation": {
            "status": rec.get("status"), "headline": rec.get("headline"),
            "conditions": rec.get("conditions") if truthy(rec.get("conditions")) else [],
        },
        "serviceability": svc,
        "documentationPath": {"level": doc_path.get("id"), "label": doc_path.get("label")} if truthy(doc_path) else None,
        "topMatches": [match(c, i) for i, c in enumerate(top)],
        "selectedLenderId": _or_none(state.get("selectedLender")),
        "estimatesDisclaimerShown": True,
    }


def _documents(state: dict, a: dict, now: datetime) -> dict:
    slips = []
    for p in state.get("payslips") if truthy(state.get("payslips")) else []:
        f = p.get("fields")
        slips.append({
            "kind": "payslip", "owner": "primary", "fileName": p.get("fileName"), "status": p.get("status"),
            "method": p.get("method"), "confidence": p.get("confidence"),
            "extracted": clean({**f, "periodStart": iso(f.get("periodStart")), "periodEnd": iso(f.get("periodEnd")), "payDate": iso(f.get("payDate"))})
            if truthy(f) else None,
        })
    other = [
        {"kind": k, "owner": "partner" if k.startswith("partner") else "primary", "status": "uploaded"}
        for k, v in js_entries(state.get("uploadedDocs") if truthy(state.get("uploadedDocs")) else {})
        if truthy(v)
    ]
    return {"items": [*slips, *other], "verificationStatus": a["income"].get("status")}


def _bank_statements(state: dict, a: Any = None, now: Any = None) -> dict:
    connected = truthy(state.get("bankConnected"))
    return {
        "connected": connected, "provider": "open-banking" if connected else None,
        "institutions": [state.get("selectedBank")] if truthy(state.get("selectedBank")) else [], "days": 90 if connected else 0,
        "conductSummary": state.get("bankConduct") if connected else None,
    }


def _business(state: dict, a: dict, now: datetime) -> dict | None:
    b = get(a, "business", "profile")
    if not truthy(b):
        return None
    sb = state.get("business")
    return {
        "entityName": b.get("entityName"), "tradingName": b.get("tradingName"), "structure": b.get("structure"), "abn": b.get("abn"),
        "acn": _or_none(b.get("acn")),
        "abnStatus": b.get("abnStatus"), "abnRegisteredMonths": b.get("abnMonths"), "gstRegistered": b.get("gstRegistered"),
        "gstRegisteredMonths": b.get("gstMonths"),
        "lookupSource": b.get("lookupSource"), "industry": {"anzsicDivision": b.get("industryCode"), "label": b.get("industry")},
        "employees": b.get("employees"),
        "turnoverBand": b.get("turnoverBand"), "premises": b.get("premises"),
        "address": {
            "street": sb.get("address"), "state": sb.get("state"), "postcode": sb.get("postcode"), "country": "AU",
        } if truthy(get(sb, "address")) else None,
    }


def _directors(state: dict, a: dict, now: datetime) -> dict | None:
    b = get(a, "business", "profile")
    if not truthy(b):
        return None

    def party(d: dict) -> dict:
        match = find(b["directors"], lambda x: strict_eq(x.get("id"), d.get("id")))
        return {
            "partyRef": f"dir_{_tpl(d, 'id')}",
            "name": d.get("name"), "role": d.get("role"), "shareholdingPercent": n(d.get("shareholding")),
            "guarantor": truthy(d.get("guarantor")), "isApplicant": truthy(d.get("isApplicant")),
            "email": _or_none(d.get("email")), "mobile": to_e164(d.get("mobile")),
            "profileStatus": nullish(get(match, "status"), "not_sent"),
            # flags only; their private answers arrive from their portal
            "summary": nullish(get(match, "summary"), None),
        }

    return {"parties": [party(d) for d in (state.get("directors") if truthy(state.get("directors")) else [])]}


def _business_financials(state: dict, a: dict, now: datetime) -> dict | None:
    f = get(a, "business", "profile", "financials")
    if not truthy(f):
        return None
    return {
        "financialYearEnd": nullish(get(state, "businessFinancials", "financialYearEnd"), None),
        "turnover": n(f.get("turnover")), "netProfitBeforeTax": n(f.get("netProfit")), "depreciation": n(f.get("depreciation")),
        "interest": n(f.get("interestPaid")),
        "addbacks": n(f.get("addbacks")), "ebitda": n(f.get("ebitda")), "basLodged": nullish(f.get("basLodged"), None),
        "atoDebt": {"amount": n(f.get("atoDebt")), "paymentPlan": truthy(f.get("atoPlan"))} if truthy(f.get("atoDebt")) else None,
        "yearsTrading": f.get("yearsTrading"),
    }


def _business_assets_liabilities(state: dict, a: dict, now: datetime) -> dict | None:
    b = get(a, "business", "profile")
    if not truthy(b):
        return None
    return {
        "assets": [{"type": x.get("type"), "description": _or_none(x.get("description")), "value": n(x.get("value"))} for x in b["assets"]],
        "liabilities": [{
            "type": x.get("type"), "lender": _or_none(x.get("lender")), "balance": n(x.get("balance")), "limit": n(x.get("limit")),
            "monthlyRepayment": n(x.get("monthly")), "toBeRefinanced": x.get("refinance"),
        } for x in b["liabilities"]],
        "netPosition": n(b.get("netPosition")),
    }


BUILDERS: dict[str, Callable[[dict, Any, datetime], dict | None]] = {
    "application": _application,
    "loan": _loan,
    "applicant.personal": _applicant_personal,
    "applicant.employment": _applicant_employment,
    "household": _household,
    "applicant.income": _applicant_income,
    "applicant.assets": _applicant_assets,
    "applicant.liabilities": _applicant_liabilities,
    "applicant.expenses": _applicant_expenses,
    "consents": _consents,
    "assessment": _assessment,
    "documents": _documents,
    "bankStatements": _bank_statements,
    "business": _business,
    "directors": _directors,
    "businessFinancials": _business_financials,
    "businessAssetsLiabilities": _business_assets_liabilities,
}


def pick_svc(s: Any) -> dict | None:
    if not truthy(s):
        return None
    return clean({
        "netMonthlyIncome": n(s.get("netMonthly")), "totalOutgoingsMonthly": n(s.get("totalOutgoings")), "surplusMonthly": n(s.get("surplus")),
        "nsr": _round_dp(s["nsr"], 100) if s.get("nsr") is not None else UNDEF,
        "dsrPercent": _round_dp(s["dsr"], 10) if s.get("dsr") is not None else UNDEF,
        "dscr": _round_dp(s["dscr"], 100) if s.get("dscr") is not None else UNDEF,
        "assessmentRate": s.get("assessmentRate"), "bufferPercent": s.get("bufferPct"),
        "maxLoan": n(s.get("maxLoan")),
    })


def build_section(key: str, state: dict, assessment: Any, now: datetime | None = None) -> dict | None:
    """One section payload, or None when the section doesn't apply (e.g. business on a consumer loan)."""
    fn = BUILDERS.get(key) if isinstance(key, str) else None
    if fn is None:
        raise ValueError(f"Unknown Aion section: {js_str(key)}")
    now = now or datetime.now()
    data = fn(state, assessment, now)
    return {"key": key, "schemaVersion": AION_SCHEMA_VERSION, "data": clean(data)} if truthy(data) else None


def sections_for_screen(screen_id: str, state: dict, assessment: Any, now: datetime | None = None) -> list[dict]:
    """Sections a screen completes, with data."""
    out = (build_section(k, state, assessment, now) for k in SECTION_BY_SCREEN.get(screen_id, []))
    return [s for s in out if s]


def build_all_sections(state: dict, assessment: Any, now: datetime | None = None) -> list[dict]:
    """Every applicable section (used for "sync all" and on submit)."""
    out = (build_section(k, state, assessment, now) for k in js_keys(BUILDERS))
    return [s for s in out if s]


SECTION_KEYS: list[str] = [*js_keys(BUILDERS), "creditFile"]
