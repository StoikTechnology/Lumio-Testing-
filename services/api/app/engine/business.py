"""
BUSINESS (COMMERCIAL) ASSESSMENT (the only implementation — ported from the retired TypeScript engine/business.ts).

Commercial credit is assessed on the BUSINESS, backed by the directors'
guarantees — not on household HEM. Three parts:

    build_business_profile()          entity, ABN/GST age, financials, assets &
                                      liabilities, directors (status only)
    assess_business_serviceability()  debt-service cover (DSCR) on EBITDA at the
                                      predicted rate + buffer, or the low-doc path
    score_business()                  the 9-factor pricing scorecard re-based on
                                      business evidence (same weights & grades)
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from ._compat import UNDEFINED, defined, ge, prop_str, pv
from .dates import as_date, get_month
from .director_credit import director_credit_indication
from .finance import aud, monthly_repayment, num, principal_from_payment
from .js import find, get, includes, js_max, js_min, js_or, js_round, js_str, nullish, to_fixed, truthy
from .pricing.rate_policy import CAPACITY, CREDIT, FACTORS, GRADES, LENDER_GRADE_MAP, OFFER, RATE_POLICY_VERSION
from .reference import ASSESSMENT, BUSINESS_PURPOSES, screen_index

PERSONAL_SCREENS = ["profile", "income", "assets", "liabilities", "expenses"]

# `business.lookupSource` values that mean the API verified the ABN itself (journey.harden →
# app/services/abr.py: "abr" live register, "demo" development-only demo register). Anything else
# ("unverified", or whatever a browser sent) leaves ABN status, ABN/GST age unknown.
VERIFIED_ABN_SOURCES = ("abr", "demo")


def _age_of(dob: Any, now: datetime) -> int | None:
    if not truthy(dob):
        return None
    d = as_date(dob)
    if d is None:
        return None
    a = now.year - d.year
    if get_month(now) < get_month(d) or (get_month(now) == get_month(d) and now.day < d.day):
        a -= 1
    return a


# House thresholds live in contracts/reference-data/assessment.json (shared with the web UI):
#   minDscr      EBITDA ÷ (existing business debt service + new repayment at predicted + buffer)
#   reviewDscr   below this the scorecard starts adding capacity risk
#   minAbnMonths under 12 months = new venture (refer)
#   maxLeverage  (business debt + new loan) ÷ annual turnover
_HOUSE = ASSESSMENT["businessHouse"]
BUSINESS_HOUSE = {
    "minDscr": _HOUSE["minDscr"],
    "reviewDscr": _HOUSE["reviewDscr"],
    "bufferPct": OFFER["serviceabilityBuffer"],
    "minAbnMonths": _HOUSE["minAbnMonths"],
    "establishedAbnMonths": _HOUSE["establishedAbnMonths"],
    "maxLeverage": _HOUSE["maxLeverage"],
}

DOC_PATHS = {
    "low": {"label": "Low doc", "maxAmount": 150000, "minAbnMonths": 24, "minGstMonths": 24, "nonPropertyMax": 75000,
            "nonPropertyMinScore": 700,
            "evidence": ["Signed serviceability declaration", "Director ID", "Tax invoice for the asset"]},
    "lite": {"label": "Lite doc", "maxAmount": 500000, "minAbnMonths": 24, "minGstMonths": 12, "unsecuredMax": 150000,
             "unsecuredMinAbnMonths": 12,
             "evidence": ["6 months business bank statements (or last 4 BAS)", "Director ID", "Tax invoice for the asset"]},
    "full": {"label": "Full doc",
             "evidence": ["Financial statements — last 2 years", "Business tax returns", "ATO portal statement",
                          "6 months business bank statements", "Director ID"]},
}


def _months_since(iso: Any, now: datetime) -> int | None:
    if not truthy(iso):
        return None
    d = as_date(iso)
    if d is None:
        return None
    return max(0, (now.year - d.year) * 12 + (get_month(now) - get_month(d)))


ASSET_LABEL: dict[str, str] = ASSESSMENT["businessAssetLabels"]
LIAB_LABEL: dict[str, str] = ASSESSMENT["businessLiabilityLabels"]


def _lookup(table: dict, key: Any) -> Any:
    return table.get(key) if isinstance(key, str) else None


def _sum(xs: Any) -> float:
    s: float = 0
    for x in xs:
        s = s + x
    return s


def build_business_profile(state: dict, now: datetime | None = None) -> dict:
    if now is None:
        now = datetime.now()
    b = js_or(state.get("business"), {})
    f = js_or(state.get("businessFinancials"), {})
    turnover, net_profit = num(f.get("turnover")), num(f.get("netProfit"))
    depreciation, interest_paid, addbacks = num(f.get("depreciation")), num(f.get("interestPaid")), num(f.get("addbacks"))
    provided = turnover > 0 and f.get("netProfit") != "" and f.get("netProfit") is not None
    same_year_costs = (
        f.get("financialYearEnd") and f.get("operatingCostsYearEnd") == f.get("financialYearEnd")
        and f.get("operatingCosts") is not None and str(f["operatingCosts"]).strip() != ""
    )
    if turnover > 0 and same_year_costs:
        provided = True
        ebitda = turnover - num(f["operatingCosts"])
    else:
        ebitda = net_profit + depreciation + interest_paid + addbacks if provided else 0

    assets = [{**a, "value": num(a.get("value")), "label": nullish(_lookup(ASSET_LABEL, a.get("type")), pv(a, "type"))}
              for a in js_or(state.get("businessAssets"), [])]
    liabilities = []
    for li in js_or(state.get("businessLiabilities"), []):
        revolving = li.get("type") in ("creditcard", "overdraft")
        liabilities.append({
            **li, "balance": num(li.get("balance")),
            "monthly": js_max(num(li.get("monthly")), num(li.get("limit")) * 0.03) if revolving else num(li.get("monthly")),
            "limit": num(li.get("limit")), "label": nullish(_lookup(LIAB_LABEL, li.get("type")), pv(li, "type")),
            "refinance": truthy(li.get("refinance")),
        })
    assets = [defined(a) for a in assets]
    liabilities = [defined(li) for li in liabilities]
    assets_total = _sum(a["value"] for a in assets)
    liab_total = _sum(js_max(li["balance"], li["limit"]) for li in liabilities)
    existing_monthly = _sum(li["monthly"] for li in liabilities if not li["refinance"])
    refinance_balance = _sum(li["balance"] for li in liabilities if li["refinance"])

    # The applicant director completes their personal profile inside this application
    personal = [screen_index(s) for s in PERSONAL_SCREENS]
    completed = js_or(state.get("completedScreens"), [])
    personal_done = len([i for i in personal if includes(completed, i)])
    if personal_done == len(personal):
        applicant_status = "completed"
    elif personal_done > 0 or includes(personal, state.get("currentScreen")):
        applicant_status = "in_progress"
    else:
        applicant_status = "not_started"
    applicant_summary = defined({
        "homeowner": includes(["mortgage", "owner"], state.get("livingStatus")) or truthy(get(state, "assets", "realestate")),
        "residency": pv(state, "residency"), "age": _age_of(state.get("dob"), now),
        "consents": len(js_or(state.get("checkedConsents"), [])),
    })
    directors = []
    for d in js_or(state.get("directors"), []):
        if truthy(d.get("isApplicant")):
            directors.append(defined({
                "id": pv(d, "id"), "name": pv(d, "name"), "role": pv(d, "role"), "shareholding": num(d.get("shareholding")),
                "guarantor": truthy(d.get("guarantor")), "isApplicant": True,
                "status": applicant_status, "progress": js_round(personal_done / len(personal) * 100),
                "summary": None if applicant_status == "not_started" else applicant_summary,
            }))
        else:
            directors.append(defined({
                "id": pv(d, "id"), "name": pv(d, "name"), "role": pv(d, "role"), "shareholding": num(d.get("shareholding")),
                "guarantor": truthy(d.get("guarantor")), "isApplicant": False,
                "status": nullish(get(d, "invite", "status"), "not_sent"), "progress": nullish(get(d, "invite", "progress"), 0),
                "summary": nullish(get(d, "invite", "summary"), None),
            }))
    required = [d for d in directors if d["guarantor"] or d["isApplicant"]]
    complete = [d for d in required if d["status"] == "completed"]
    guarantors = [d for d in directors if d["guarantor"]]
    homeowner = any(truthy(get(d, "summary", "homeowner")) for d in guarantors)
    applicant_director = nullish(find(directors, lambda d: d["isApplicant"]), directors[0] if directors else None, None)

    verified = b.get("lookupSource") in VERIFIED_ABN_SOURCES and truthy(b.get("entityName"))
    gst_registered = verified and b.get("gstRegistered") is True
    abn_months = _months_since(b.get("abnRegisteredFrom"), now) if verified else None
    gst_months = _months_since(b.get("gstRegisteredFrom"), now) if gst_registered else 0
    ato_debt = num(f.get("atoDebt"))
    purpose = find(BUSINESS_PURPOSES, lambda p: p["id"] == state.get("businessPurpose"))

    return defined({
        "structure": pv(b, "structure"), "entityName": js_or(b.get("entityName"), b.get("tradingName"), ""),
        "tradingName": js_or(b.get("tradingName"), ""), "abn": js_or(b.get("abn"), ""), "acn": js_or(b.get("acn"), ""),
        "abnStatus": js_or(b.get("abnStatus"), "") if verified else "", "abnMonths": abn_months, "gstRegistered": gst_registered,
        "gstMonths": nullish(gst_months, 0),
        "lookedUp": verified, "lookupSource": js_or(b.get("lookupSource"), ""),
        "industry": js_or(b.get("industry"), ""), "industryCode": js_or(b.get("industryCode"), ""),
        "employees": js_or(b.get("employees"), ""), "turnoverBand": js_or(b.get("turnoverBand"), ""),
        "premises": js_or(b.get("premises"), ""),
        "address": " ".join(x if isinstance(x, str) else js_str(x)
                            for x in [b.get("address"), b.get("state"), b.get("postcode")] if truthy(x)),
        "state": js_or(b.get("state"), ""), "postcode": js_or(b.get("postcode"), ""),
        "purpose": pv(state, "businessPurpose"),
        "purposeLabel": purpose["title"] if purpose is not None and "title" in purpose else UNDEFINED,
        "financials": defined({
            "provided": provided, "turnover": turnover, "netProfit": net_profit, "depreciation": depreciation,
            "interestPaid": interest_paid, "addbacks": addbacks, "ebitda": ebitda,
            "yearsTrading": js_or(num(f.get("yearsTrading")), None), "financialYearEnd": pv(f, "financialYearEnd"),
            "basLodged": pv(f, "basLodged"), "atoDebt": ato_debt, "atoPlan": pv(f, "atoPlan"),
            "margin": ebitda / turnover if truthy(turnover) else None,
        }),
        "assets": assets, "liabilities": liabilities, "assetsTotal": assets_total, "liabTotal": liab_total,
        "existingMonthly": existing_monthly, "refinanceBalance": refinance_balance, "netPosition": assets_total - liab_total,
        "directors": directors, "guarantors": len(guarantors), "profilesRequired": len(required), "profilesComplete": len(complete),
        "homeowner": homeowner, "applicantDirector": applicant_director,
        "applicantSummary": nullish(get(applicant_director, "summary"), None),
        "bureauScore": js_or(num(state.get("bureauScore")), None),
        "directorCreditIndication": director_credit_indication(state),
    })


def doc_path(biz: dict, loan: dict) -> dict:
    """Which documentation path the business qualifies for, plus why each better path fails."""
    L, T = DOC_PATHS["low"], DOC_PATHS["lite"]
    abn = nullish(biz.get("abnMonths"), 0)
    gst = biz.get("gstMonths") if truthy(biz.get("gstRegistered")) else 0
    f = biz["financials"]
    ato_block = f["atoDebt"] > 0 and not truthy(f.get("atoPlan"))
    low: list[str] = []
    lite: list[str] = []
    amount = loan["amount"]
    is_asset = truthy(loan.get("isAsset"))

    if not is_asset:
        low.append("Low doc is for asset finance only")
    if abn < L["minAbnMonths"]:
        low.append(f"ABN {js_str(abn)} months (needs {L['minAbnMonths']})")
    if gst < L["minGstMonths"]:
        low.append(f"GST {js_str(gst)} months (needs {L['minGstMonths']})" if truthy(biz.get("gstRegistered")) else "Not GST registered")
    if amount > L["maxAmount"]:
        low.append(f"Amount above {aud(L['maxAmount'])}")
    if not truthy(biz.get("homeowner")):
        if amount > L["nonPropertyMax"]:
            low.append(f"No property-backed director — non-property-backed limit {aud(L['nonPropertyMax'])}")
        elif nullish(biz.get("bureauScore"), 0) < L["nonPropertyMinScore"]:
            low.append(f"No property-backed director — needs credit score ≥ {L['nonPropertyMinScore']}")
    if ato_block:
        low.append("ATO debt not on a payment plan")
    if f.get("basLodged") is False:
        low.append("BAS not up to date")

    if is_asset:
        if abn < T["minAbnMonths"]:
            lite.append(f"ABN {js_str(abn)} months (needs {T['minAbnMonths']})")
        if gst < T["minGstMonths"]:
            lite.append(f"GST {js_str(gst)} months (needs {T['minGstMonths']})" if truthy(biz.get("gstRegistered")) else "Not GST registered")
        if amount > T["maxAmount"]:
            lite.append(f"Amount above {aud(T['maxAmount'])}")
    else:
        if abn < T["unsecuredMinAbnMonths"]:
            lite.append(f"ABN {js_str(abn)} months (needs {T['unsecuredMinAbnMonths']})")
        if amount > T["unsecuredMax"]:
            lite.append(f"Unsecured amount above {aud(T['unsecuredMax'])}")
    if ato_block:
        lite.append("ATO debt not on a payment plan")
    if f.get("basLodged") is False:
        lite.append("BAS not up to date")

    looked = truthy(biz.get("lookedUp"))  # ABN verified by the API — ABN / GST age are unknown otherwise
    pid = "full" if not looked else "low" if not low else "lite" if not lite else "full"
    P = DOC_PATHS[pid]
    if pid == "low":
        why = (f"ABN {js_str(abn)} months and GST {js_str(gst)} months, "
               f"{'a property-backed director' if truthy(biz.get('homeowner')) else 'strong director credit'} and "
               f"{aud(amount)} within the low-doc limit")
    elif pid == "lite":
        why = (f"Established ABN ({js_str(abn)} months){f' and GST ({js_str(gst)} months)' if is_asset else ''}"
               " — lenders can assess on bank statements instead of financials")
    else:
        why = "Verify the ABN on the ABR to check low-doc and lite-doc eligibility" if not looked else f"Financials needed: {'; '.join(lite)}"
    if pid == "lite":
        upgrade = f"Low doc needs: {'; '.join(low)}"
    elif pid == "full" and looked:
        upgrade = f"Lite doc needs: {'; '.join(lite)}"
    else:
        upgrade = None
    return {"id": pid, "label": P["label"], "evidence": P["evidence"], "why": why, "upgrade": upgrade,
            "reasons": {"low": low, "lite": lite}}


def low_doc_path(biz: dict, loan: dict) -> dict:
    """Back-compat: low-doc style path (no financials needed) available?"""
    d = doc_path(biz, loan)
    return {"eligible": d["id"] != "full", "reasons": d["reasons"]["lite"], "path": d}


def assess_business_serviceability(biz: dict, loan: dict, rate: Any = None, principal: Any = None) -> dict:
    """Business serviceability, shaped like the consumer result so cards, console and headline can read it."""
    f = biz["financials"]
    P = nullish(principal, loan.get("amount"))
    term = js_or(loan.get("termMonths"), 60)
    buffer = BUSINESS_HOUSE["bufferPct"]
    ref_rate = nullish(rate, CAPACITY["referenceRate"])
    assessment_rate = ref_rate + buffer
    balloon = js_or(loan.get("balloonPct"), 0) / 100 * P
    new_repay_actual = monthly_repayment(P, ref_rate, term, balloon)
    new_repay_assess = monthly_repayment(P, assessment_rate, term, balloon)
    low = low_doc_path(biz, loan)
    provided = truthy(f.get("provided"))
    mode = "dscr" if provided else "lowdoc" if low["eligible"] else "pending"

    available = f["ebitda"] / 12 if provided else 0
    total_outgoings = biz["existingMonthly"] + new_repay_assess
    dscr = available / total_outgoings if provided and total_outgoings > 0 else None
    surplus = available - total_outgoings if provided else 0
    # Max loan: repayment capacity at min DSCR, less existing debt service
    capacity = available / BUSINESS_HOUSE["minDscr"] - biz["existingMonthly"] if provided else 0
    max_loan = (principal_from_payment(capacity, assessment_rate, term, js_or(loan.get("balloonPct"), 0))
                if provided and capacity > 0 else 0)
    total_debt = biz["liabTotal"] - biz["refinanceBalance"] + P

    return {
        "business": True, "mode": mode, "lowDoc": low, "docPath": low["path"],
        "grossAnnual": 0 if mode == "pending" else f["ebitda"] if provided else 1,
        "grossMonthly": f["turnover"] / 12, "netMonthly": available,
        "ebitda": f["ebitda"], "turnover": f["turnover"],
        "commitmentsMonthly": biz["existingMonthly"], "newRepayActual": new_repay_actual, "newRepayAssess": new_repay_assess,
        "totalOutgoings": total_outgoings,
        "assessmentRate": assessment_rate, "bufferPct": buffer,
        "surplus": surplus, "dscr": dscr, "nsr": dscr,
        "dsr": (total_outgoings / available) * 100 if available > 0 else None,
        "leverage": total_debt / f["turnover"] if truthy(f["turnover"]) else None,
        "totalDebt": total_debt, "maxLoan": max_loan,
        "thresholds": {"minSurplus": 0, "minNsr": BUSINESS_HOUSE["minDscr"], "minDscr": BUSINESS_HOUSE["minDscr"], "maxDsr": 80},
        "hem": 0,
    }


def _fixed_or_undefined(v: Any, d: int) -> str:
    """`${v?.toFixed(d)}`"""
    return "undefined" if v is None else to_fixed(v, d)


def business_house_rules(biz: dict, svc: dict, loan: dict) -> list[dict]:
    """House rules for the commercial path (labelled as house checks, not lender policy)."""
    rules: list[dict] = []

    def add(rid: str, category: str, label: str, policy: str, actual: Any, result: str, reason: Any) -> None:
        rules.append({"category": category, "id": rid, "label": label, "policy": policy, "actual": actual, "result": result,
                      "reason": reason, "house": True,
                      "sources": [{"label": policy, "result": result.upper(), "kind": "house",
                                   "source": "Unified house policy (commercial)"}]})

    H = BUSINESS_HOUSE
    if svc["mode"] == "dscr":
        ok = ge(svc.get("dscr"), H["minDscr"]) if svc.get("dscr") is not None else False
        add("b-dscr", "Serviceability", "Debt-service cover (house)",
            f"EBITDA ÷ business debt service ≥ {to_fixed(H['minDscr'], 2)}× at predicted rate + {js_str(svc['bufferPct'])}%",
            f"{_fixed_or_undefined(svc.get('dscr'), 2)}×", "pass" if ok else "fail",
            None if ok else f"Cover {_fixed_or_undefined(svc.get('dscr'), 2)}× — max serviceable {aud(svc['maxLoan'])}")
        if svc.get("leverage") is not None:
            lev_ok = svc["leverage"] <= H["maxLeverage"]
            add("b-leverage", "Serviceability", "Business leverage (house)", f"Debt ≤ {to_fixed(H['maxLeverage'], 1)}× turnover",
                f"{to_fixed(svc['leverage'], 2)}×", "pass" if lev_ok else "review", None if lev_ok else "High leverage — lender to confirm")
    elif svc["mode"] == "lowdoc":
        dp = svc["docPath"]
        add("b-lowdoc", "Employment & income", f"{js_str(dp['label'])} path (house)", dp["why"], dp["label"], "review",
            " + ".join(dp["evidence"]))
    else:
        reasons = svc["lowDoc"]["reasons"]
        add("b-financials", "Employment & income", "Business financials (house)",
            "Turnover & net profit (last FY) — or low/lite-doc eligibility", "Not provided", "pending",
            f"Full doc: {'; '.join(reasons)}" if reasons else "Enter business financials")

    if not truthy(biz.get("lookedUp")):
        entered = truthy(biz.get("abn"))
        add("b-abn", "Applicant", "ABN verified (house)", "Active ABN confirmed on the ABR",
            "Not verified on the ABR" if entered else "No ABN", "pending",
            "ABN to be verified on the ABR (status and registration dates unknown)" if entered else "Enter the business ABN")
    elif truthy(biz.get("abnStatus")) and biz["abnStatus"] != "Active":
        add("b-abn", "Applicant", "ABN verified (house)", "Active ABN", biz["abnStatus"], "fail", "ABN is not active")
    else:
        add("b-abn", "Applicant", "ABN verified (house)", "Active ABN confirmed on the ABR", f"Active · {prop_str(biz, 'lookupSource')}",
            "pass", None)

    if biz.get("abnMonths") is not None:
        m = biz["abnMonths"]
        est = m >= H["establishedAbnMonths"]
        add("b-abnage", "Employment & income", "Time trading (house)",
            f"ABN ≥ {H['establishedAbnMonths']} months (new venture < {H['minAbnMonths']})", f"{js_str(m)} months",
            "pass" if est else "review",
            None if est else "New venture — asset-backed guarantor and deposit usually required" if m < H["minAbnMonths"]
            else "Under 2 years — fewer lenders, full-doc")

    f = biz["financials"]
    if f["atoDebt"] > 0:
        plan = truthy(f.get("atoPlan"))
        add("b-ato", "Credit & conduct", "ATO debt (house)", "No ATO debt, or on an approved payment plan",
            f"{aud(f['atoDebt'])}{' · on plan' if plan else ' · no plan'}",
            "review" if plan else "fail", "Payment plan and compliance to be confirmed" if plan else "ATO debt with no payment plan")
    if f.get("basLodged") is False:
        add("b-bas", "Credit & conduct", "BAS lodgement (house)", "BAS lodged and up to date", "Behind", "review",
            "Lodge outstanding BAS before submission")

    if truthy(loan.get("isBusiness")) and biz.get("guarantors") == 0:
        add("b-guarantor", "Applicant", "Director guarantee (house)", "At least one director guarantor", "None", "fail",
            "Nominate a director guarantor")
    elif truthy(biz.get("profilesRequired")):
        done = biz["profilesComplete"] == biz["profilesRequired"]
        add("b-profiles", "Applicant", "Director profiles (house)", "Every guarantor completes a private profile & consent",
            f"{js_str(biz['profilesComplete'])}/{js_str(biz['profilesRequired'])}",
            "pass" if done else "pending", None if done else f"{js_str(biz['profilesRequired'] - biz['profilesComplete'])} director profile(s) outstanding")
    else:
        add("b-profiles", "Applicant", "Director profiles (house)", "Every guarantor completes a private profile & consent",
            "No directors added", "pending", "Add directors and send secure links")
    return rules


# ── Business scorecard (same 9 factors, weights and grades) ──────────────────
def _clamp01(x: float) -> float:
    return js_max(0, js_min(1, x))


def _lerp(v: float, best: float, worst: float) -> float:
    return _clamp01((v - best) / (worst - best))


def score_business(profile: dict, biz: dict, svc_ref: dict, bureau_score: Any) -> dict:
    loan = profile["loan"]
    f: list[dict] = []

    def add(fid: str, label: str, points: float, inp: str, missing: bool = False) -> None:
        mx = FACTORS[fid]["max"]
        f.append({"id": fid, "label": label, "max": mx, "points": js_round(js_max(0, js_min(mx, points)) * 10) / 10,
                  "input": inp, "missing": missing})

    fin = biz["financials"]

    # 1 Guarantor credit
    if truthy(bureau_score):
        add("credit", "Guarantor credit score", _lerp(CREDIT["best"] - bureau_score, 0, CREDIT["best"] - CREDIT["worst"]) * FACTORS["credit"]["max"],
            f"Lead guarantor Equifax {js_str(bureau_score)}")
    else:
        add("credit", "Guarantor credit score", CREDIT["missingPoints"], "Not retrieved", True)

    # 2 Capacity: DSCR at the house reference rate
    mode = svc_ref.get("mode")
    if mode == "dscr":
        dscr = svc_ref.get("dscr")
        add("capacity", "Debt-service cover", _lerp(2.0 - (dscr if dscr is not None else 0), 0, 2.0 - 1.0) * FACTORS["capacity"]["max"],
            f"DSCR {to_fixed(dscr, 2)}× at {js_str(CAPACITY['referenceRate'])}% + {js_str(svc_ref.get('bufferPct'))}%")
    elif mode == "lowdoc":
        add("capacity", "Debt-service cover", FACTORS["capacity"]["max"] * 0.6, f"{js_str(svc_ref['docPath']['label'])} — no financials", True)
    else:
        add("capacity", "Debt-service cover", FACTORS["capacity"]["max"], "No financials", True)

    # 3 Leverage
    if svc_ref.get("leverage") is not None and truthy(fin.get("provided")):
        add("debt", "Business leverage", _lerp(svc_ref["leverage"], 0.2, 1.0) * FACTORS["debt"]["max"],
            f"Debt {to_fixed(svc_ref['leverage'], 2)}× turnover")
    else:
        add("debt", "Business leverage", FACTORS["debt"]["max"] * 0.6, "Turnover not provided", True)

    # 4 Trading history
    m = biz.get("abnMonths")
    if m is None:
        trade_pts = FACTORS["employment"]["max"]
    else:
        trade_pts = 0 if m >= 60 else 2 if m >= 36 else 4 if m >= 24 else 7 if m >= 12 else 10
    add("employment", "Time trading", trade_pts, "ABN not verified" if m is None else f"ABN {js_str(m)} months", m is None)

    # 5 Evidence
    provided = truthy(fin.get("provided"))
    bas_current = fin.get("basLodged") is True
    ev = (0 if bas_current else 2) if provided else 4 if mode == "lowdoc" else FACTORS["evidence"]["max"]
    if provided:
        ev_in = f"Financials{' + BAS current' if bas_current else ''}"
    elif mode == "lowdoc":
        ev_in = svc_ref["docPath"]["label"]
    else:
        ev_in = "None yet"
    add("evidence", "Financial evidence", ev, ev_in, not provided and mode != "lowdoc")

    # 6 Stability: GST history + premises
    gst_reg = truthy(biz.get("gstRegistered"))
    gm = biz.get("gstMonths")
    gst_pts = 5 if not gst_reg else 0 if gm >= 24 else 2 if gm >= 12 else 4
    prem_pts = nullish(_lookup({"owned": 0, "leased": 1, "home": 1, "mobile": 2}, biz.get("premises")), 1)
    add("stability", "GST history & premises", gst_pts + prem_pts,
        f"{f'GST {js_str(gm)} mo' if gst_reg else 'No GST'} · {js_str(js_or(biz.get('premises'), 'premises ?'))}")

    # 7 Security
    if loan.get("product") == "equipment":
        sec = nullish(_lookup({"primary": 3, "secondary": 5, "tertiary": 7}, loan.get("equipmentClass")), 5)
        sec_in = f"{prop_str(loan, 'equipmentClass')} equipment"
    elif truthy(loan.get("isAsset")):
        sec = 4 if loan.get("vehicleCondition") == "used" else 2
        sec_in = f"{prop_str(loan, 'vehicleCondition')} {prop_str(loan, 'noun')}"
    else:
        sec = 10
        sec_in = "Unsecured"
    if truthy(biz.get("homeowner")):
        sec -= 2
        sec_in += " · property-backed guarantor"
    add("security", "Security & backing", sec, sec_in)

    # 8 Conduct: ATO + statements
    connected = truthy(get(profile, "bank", "connected"))
    ato = fin["atoDebt"] > 0
    plan = truthy(fin.get("atoPlan"))
    conduct = (3 if plan else 5) if ato else 3 if fin.get("basLodged") is False else 0 if connected else 2
    if ato:
        conduct_in = f"ATO debt {aud(fin['atoDebt'])}{' (plan)' if plan else ''}"
    else:
        conduct_in = "Clean statements" if connected else "Statements not connected"
    add("conduct", "Tax & bank conduct", conduct, conduct_in)

    # 9 Structure: guarantees + loan size vs turnover
    g = 4 if biz.get("guarantors") == 0 else 0 if biz["profilesComplete"] >= biz["profilesRequired"] and truthy(biz["profilesRequired"]) else 2
    turnover = fin.get("turnover")
    size = (1 if loan["amount"] / turnover > 0.5 else 0) if truthy(turnover) else 1
    loan_txt = f"{js_str(js_round(loan['amount'] / turnover * 100))}% of turnover" if truthy(turnover) else "vs turnover ?"
    add("structure", "Guarantees & loan size", g + size,
        f"{js_str(biz['profilesComplete'])}/{js_str(biz['profilesRequired'])} guarantor profiles · loan {loan_txt}")

    total = js_round(_sum(x["points"] for x in f) * 10) / 10
    grade = next((gr for gr in GRADES if total <= gr["max"]), None)
    completeness = _sum(x["max"] for x in f if not x["missing"]) / 100

    def pick(table: list) -> Any:
        return next(row for row in table if total <= row[0])[1]

    return {
        "version": f"{RATE_POLICY_VERSION} · commercial", "business": True,
        "factors": f, "total": total, "grade": grade, "completeness": completeness,
        "lenderGrades": {"liberty": pick(LENDER_GRADE_MAP["liberty"]), "pepper": pick(LENDER_GRADE_MAP["pepper"])},
    }
