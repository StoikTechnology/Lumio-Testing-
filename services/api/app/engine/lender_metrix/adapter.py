"""
LENDER METRIX ADAPTER (the only implementation — ported from the retired TypeScript engine/lenderMetrix/adapter.ts)
─────────────────────────────────────────────────────────────────────────────
Connects the customer journey to the real lender policy matrix (engine.py):

  1. to_scenario()     journey profile → Lender Metrix scenario inputs.
                       Anything the journey does not collect is sent as the
                       matrix's own "unknown" value, or — where the matrix
                       needs a number — a clearly flagged ASSUMPTION.
  2. LM.match()        the matrix screens every lender product and returns
                       cited PASS / FAIL / UNKNOWN checks, rate bands, fees,
                       lifetime costs and a weighted ranking.
  3. to_result()       each product → the shape the console & cards use,
                       with house income-verification and serviceability
                       checks layered on top (labelled as house checks,
                       never as lender policy).
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from .._compat import div, ge, gt, le, prop_str
from ..benchmarks import COMPARISON_BENCHMARK, NON_TAXABLE_INCOME, annual_tax
from ..business import assess_business_serviceability, business_house_rules
from ..finance import aud, comparison_rate, monthly_repayment
from ..js import (
    get,
    includes,
    is_finite,
    js_entries,
    js_max,
    js_min,
    js_or,
    js_round,
    js_str,
    js_values,
    locale_en_au,
    nullish,
    plus,
    to_fixed,
    to_number,
    truthy,
    unique,
)
from ..pricing.rate_policy import CONTROLS, OFFER
from ..pricing.rate_predictor import predict_rate
from ..reference import ASSESSMENT
from ..serviceability import assess_serviceability
from .defaults import DEFAULTS
from .engine import LM

MATRIX_VERSION = f"Lender Metrix {js_str(LM.version)} · sources as of {js_str(LM.asOf)}"

CATEGORIES: list[str] = ASSESSMENT["matrixCategories"]

# House serviceability — Unified Loans' own screen, NOT a lender rule. The
# matrix notes its surplus checks are illustrative; lenders run their own
# calculators. Tune these to your credit policy.
HOUSE = {
    "id": "house",
    "income": {"shading": {"wage": 1, "overtime": 0.8, "rental": 0.8, "investment": 0.8, "family": 1, "pension": 1, "child": 1,
                           "super": 1, "selfemployed": 1, "other": 0.5}},
    "serviceability": {"bufferPct": OFFER["serviceabilityBuffer"], "minSurplus": 100, "minNsr": 1.05, "maxDsr": 50, "maxDti": 7,
                       "hemLoading": 1, "cardFactor": 0.038},
    "income_variance": {"review": 10, "decline": 25},
}

# Official logo files go in public/lender-logos/<slug>.png (from each lender's
# broker marketing kit). Missing file → the card shows the lettered badge.
LENDER_META = {
    "Firstmac": {"abbr": "FMC", "logo": "lender-logos/firstmac.png", "bg": "linear-gradient(135deg,#0B3C5D 0%,#1D6FA3 100%)"},
    "Wisr": {"abbr": "WSR", "logo": "lender-logos/wisr.png", "bg": "linear-gradient(135deg,#0F766E 0%,#2DD4BF 100%)"},
    "NOW Finance": {"abbr": "NOW", "logo": "lender-logos/now-finance.png", "bg": "linear-gradient(135deg,#9D174D 0%,#EC4899 100%)"},
    "Pepper Money": {"abbr": "PEP", "logo": "lender-logos/pepper-money.png", "bg": "linear-gradient(135deg,#B91C1C 0%,#F87171 100%)"},
    "Branded Financial Services": {"abbr": "BFS", "logo": "lender-logos/branded-financial.png",
                                   "bg": "linear-gradient(135deg,#1E3A8A 0%,#60A5FA 100%)"},
    "Alex Bank": {"abbr": "ALX", "logo": "lender-logos/alex-bank.png", "bg": "linear-gradient(135deg,#111827 0%,#4B5563 100%)"},
    "Liberty": {"abbr": "LIB", "logo": "lender-logos/liberty.png", "bg": "linear-gradient(135deg,#6D28D9 0%,#A78BFA 100%)"},
    "Latitude": {"abbr": "LAT", "logo": "lender-logos/latitude.png", "bg": "linear-gradient(135deg,#1D4ED8 0%,#38BDF8 100%)"},
}

ALEX_PURPOSE = {
    "debt": "debtConsolidation", "travel": "lifestyle", "medical": "medical", "furnishing": "smallPurchase",
    "education": "lifestyle", "renovation": "homeImprovement", "vehicle": "vehiclePurchase", "solar": "green", "other": "unknown",
}

_EMP_MAP = {"full-time": "payg", "part-time": "payg", "casual": "casual", "contract": "casual", "self-employed": "self"}

# JS: /\b(\d{4})\b(?!.*\b\d{4}\b)/ — ASCII \b/\d, and `.` stops at JS line terminators.
_POSTCODE_RE = re.compile(r"\b([0-9]{4})\b(?![^\n\r  ]*\b[0-9]{4}\b)", re.ASCII)


def _lookup(table: dict, key: Any) -> Any:
    return table.get(key) if isinstance(key, str) else None


def _num_nan(v: Any) -> float:
    """Number(v) where None (JS undefined) is NaN."""
    return float("nan") if v is None else to_number(v)


# ── 1. Journey → scenario ─────────────────────────────────────────────────
def to_scenario(profile: dict, income: dict, svc_base: Any, score: Any, controls: Any = None, biz: Any = None,
                now: datetime | None = None) -> dict:
    if controls is None:
        controls = {}
    if now is None:
        now = datetime.now()
    loan, ap, emp = profile["loan"], profile["applicant"], profile["employment"]
    expenses, liabilities, bank, bureau, documents = (profile["expenses"], profile["liabilities"], profile["bank"],
                                                      profile["bureau"], profile["documents"])
    assumptions: list[dict] = []

    def assume(field: str, value: Any, why: str) -> Any:
        assumptions.append({"field": field, "value": value, "why": why})
        return value

    year = now.year

    # Product
    product: Any = "personal"
    if truthy(loan.get("isAsset")) or truthy(loan.get("isBusiness")):
        product = loan.get("matrixProduct")  # car · caravan · motorbike · commercial · equipment · null (no policy)
    elif truthy(loan.get("secured")):
        product = "caravan" if loan.get("securityAssetType") == "caravan" else "securedPersonal"
    if loan.get("product") == "motorhome":
        assume("Motorhome policy", "caravan / RV",
               "Matrix has no separate motorhome product — screened under each lender's caravan & recreational-vehicle policy")

    # Income: after-tax monthly on the assessed (verified-where-available) figure
    by_type = js_or(income.get("byType"), {})
    gross: Any = 0
    for v in js_values(by_type):
        gross = plus(gross, v)
    taxable: Any = 0
    for t, v in js_entries(by_type):
        if t not in NON_TAXABLE_INCOME:
            taxable = plus(taxable, v)
    net_monthly = (gross - annual_tax(taxable)) / 12 if truthy(gross) else 0
    govt = plus(plus(js_or(by_type.get("family"), 0), js_or(by_type.get("pension"), 0)), js_or(by_type.get("child"), 0))

    commitments: Any = 0
    for li in liabilities:
        if truthy(li.get("consolidate")):
            continue
        if li.get("type") == "creditcard":
            commitments = commitments + js_max(li.get("limit"), li.get("balance")) * 0.038
        else:
            commitments = plus(commitments, js_or(li.get("monthly"), 0))

    parts_pc = get(profile, "addressParts", "postcode")
    if truthy(parts_pc):
        postcode = parts_pc
    else:
        addr = js_or(profile.get("address"), "")
        m = _POSTCODE_RE.search(addr) if isinstance(addr, str) else None
        postcode = m.group(1) if m else None
    if postcode is None:
        postcode = assume("Postcode", "4000", "No postcode in the address — excluded-postcode rules use a Brisbane default")
    bs = get(biz, "applicantSummary")
    if biz is not None:
        age = nullish(get(bs, "age"), None)
        if age is None:
            age = assume("Guarantor age", 40, "Lead director has not finished their private profile")
        tenure = biz.get("abnMonths")
        if tenure is None:
            tenure = assume("ABN age (months)", 24, "ABN not verified on the ABR")
    else:
        age = ap.get("age")
        if age is None:
            age = assume("Age", 35, "Date of birth not entered")
        tenure = emp.get("currentTenureMonths")
        if tenure is None:
            tenure = assume("Current role (months)", 24, "Time in role not entered")

    if biz is not None:
        housing = "owner" if truthy(biz.get("homeowner")) else "rent" if truthy(bs) else "other"
    elif includes(["mortgage", "owner"], ap.get("livingStatus")):
        housing = "owner"
    elif includes(["rent---agent", "rent---private"], ap.get("livingStatus")):
        housing = "rent"
    else:
        housing = "other"

    # Asset
    is_asset = product != "personal"
    asset_age: Any = 0
    build_year: Any = year
    odometer: Any = 0
    asset_value = js_or(loan.get("price"), loan.get("amount"))
    if truthy(loan.get("isAsset")):
        veh = loan.get("vehicle")
        if truthy(get(veh, "year")):  # from rego / VIN / catalogue
            build_year = to_number(veh["year"])
            asset_age = js_max(0, year - build_year)
        if loan.get("vehicleCondition") == "used":
            if not truthy(get(veh, "year")):
                noun = loan.get("noun")
                asset_age = assume(f"{noun[:1].upper()}{noun[1:]} age (years)", 5, f"Build year not captured for used {js_str(noun)}s")
                build_year = year - asset_age
            if loan.get("product") == "equipment":
                odometer = 0
            elif _num_nan(get(veh, "odometer")) > 0:
                odometer = to_number(veh["odometer"])
            else:
                odometer = assume("Odometer (km)", 75000, "Odometer not captured")
    elif truthy(loan.get("secured")):
        asset_value = assume("Security value", js_round(loan["amount"] * 1.2), "Security asset value not captured (assumed 120% of loan)")
        asset_age = assume("Security age (years)", 5, "Security asset age not captured")
        build_year = year - asset_age
        odometer = 75000
    licence = assume("Driver licence", "open", "Licence type not captured") if is_asset and loan.get("product") != "equipment" else "open"

    conduct = bank.get("conduct") if truthy(bank.get("connected")) else None

    def yn(v: Any) -> str:
        return "unknown" if v is None else "yes" if truthy(v) else "no"

    if biz is not None:
        bres = get(bs, "residency")
        residency = ("other" if bres == "visa" else bres) if truthy(bres) else "citizen"
    elif not truthy(ap.get("residency")):
        # Not answered yet (the Profile step comes after the first estimates): assume, like age and tenure.
        residency = assume("Residency", "citizen", "Residency not answered yet")
    else:
        residency = "other" if ap.get("residency") == "visa" else ap.get("residency")

    months = loan.get("termMonths")
    if not truthy(months):
        months = assume("Term (months)", 60, "Loan term not selected")

    self_emp = biz is not None or emp.get("primaryType") == "self-employed"
    ctm = emp.get("currentTenureMonths")
    scenario = {
        **DEFAULTS,
        "product": product,
        "amount": js_round(loan["amount"]),
        "months": months,
        "age": age,
        "residency": residency,
        "housing": housing, "postcode": postcode, "licence": licence,
        "grossIncome": js_round(gross),
        "netMonthly": js_round(net_monthly),
        "expenses": js_round(js_max(expenses["declaredMonthly"], nullish(get(svc_base, "hem"), 0)) + expenses["rentMonthly"]),
        "commitments": js_round(commitments),
        "employment": "self" if biz is not None else nullish(_lookup(_EMP_MAP, emp.get("primaryType")), "payg"),
        "currentMonths": tenure,
        "combinedMonths": js_max(js_or(emp.get("historyMonths"), 0), tenure),
        "businessMonths": tenure if self_emp else 0,
        "abnMonths": tenure if self_emp else 0,
        "score": js_or(bureau.get("score"), 0),
        "bankruptcy": "unknown", "adverse": "unknown",
        "assetAge": asset_age, "buildYear": build_year, "assetValue": js_max(1, js_round(asset_value)),
        "condition": "used" if loan.get("vehicleCondition") == "used" else "new",
        "powertrain": loan.get("vehiclePowertrain"),
        "odometer": odometer,
        "sale": "private" if loan.get("purchaseType") == "private" else "dealer",
        # Electric (ev) or plug in hybrid (phev) from the journey's powertrain answer or the identified vehicle's
        # fuel type. Firstmac's new green car rate is fully electric only (engine.py uses powertrain == "ev");
        # Wisr's discount uses green; Liberty's uses plugInElectric. The lender verifies the vehicle.
        "green": loan.get("vehiclePowertrain") in ("ev", "phev"),
        "plugInElectric": ("yes" if loan.get("vehiclePowertrain") in ("ev", "phev")
                           else "no" if loan.get("vehiclePowertrain") == "combustion" else "unknown"),
        "brokerFee": nullish(controls.get("brokerage"), CONTROLS["brokerage"]["default"]), "financeFees": True,
        "visaRemainingMonths": nullish(ap.get("visaMonthsRemaining"), 0),
        "governmentShare": js_round(div(govt, gross) * 100) if truthy(gross) else -1,
        "emailAvailable": "yes" if truthy(ap.get("email")) else "unknown",
        "primaryResidence": "no" if product == "caravan" else "unknown",
        "probation": "unknown" if ctm is None else "no" if ge(ctm, 6) else "unknown",
        "dishonours": yn(conduct == "dishonours") if truthy(conduct) else "unknown",
        "payday": "no" if truthy(conduct) else "unknown",
        "gamblingShare": (35 if conduct == "gambling" else 0) if truthy(conduct) else -1,
        "alexLoanPurpose": "vehiclePurchase" if truthy(loan.get("isAsset")) else nullish(_lookup(ALEX_PURPOSE, loan.get("purpose")), "unknown"),
        "alexSecurityType": "caravan" if product == "caravan" else "car",
        "alexPurchasePrice": js_round(loan.get("price")) if truthy(loan.get("isAsset")) else 0,
        "alexDeposit": js_round(js_or(loan.get("deposit"), 0)),
        "alexStatementDays": 90 if truthy(conduct) else 0,
        "alexStatementAge": 1 if truthy(conduct) else -1,
        "alexGamblingNetPct": (10 if conduct == "gambling" else 0) if truthy(conduct) else -1,
        "doc_income": "yes" if len(documents["payslips"]) else "unknown",
        "doc_statements": "yes" if truthy(bank.get("connected")) else "unknown",
        "doc_id": "yes" if truthy(get(documents, "uploaded", "licence")) else "unknown",
        "rankingWeights": LM.defaultWeights,
    }
    # Commercial: business facts replace the consumer income & household fields
    if biz is not None:
        fin = biz["financials"]
        provided = truthy(fin.get("provided"))
        scenario.update({
            "gstRegistered": "yes" if truthy(biz.get("gstRegistered")) else "no" if truthy(biz.get("lookedUp")) else "unknown",
            "gstMonths": js_or(biz.get("gstMonths"), 0),
            "equipmentClass": js_or(loan.get("equipmentClass"), "primary"),
            "pepperCommercialAsset": loan.get("equipmentClass") if loan.get("equipmentClass") in ("secondary", "tertiary") else "motor",
            "grossIncome": js_round(fin["ebitda"] if provided else 0),
            "netMonthly": js_round(fin["ebitda"] / 12 if provided else 0),
            "expenses": 0,
            "commitments": js_round(biz["existingMonthly"]),
            "doc_business": "yes" if provided else "unknown",
            "doc_income": "yes" if provided else "unknown",
            "emailAvailable": "yes",
        })
        if not provided:
            assume("Business income", "not provided", "Commercial checks run without financials (low-doc or pending)")
    # The declaration is a screening input; verified bureau data takes precedence.
    indication = biz.get("directorCreditIndication", {}) if biz is not None else {}
    if bureau.get("score") is None and indication.get("complete"):
        scenario["score"] = indication["lowestScore"]
        scenario["scoreSource"] = indication["source"]
        scenario["scoreVerified"] = False
        assume("Director Equifax score", indication["lowestScore"],
               "Lowest complete director declaration; requires bureau model and score verification")
    # Predicted lender grades/scores from the Unified scorecard (lender assigns the final grade).
    if truthy(score) and (gt(get(svc_base, "grossAnnual"), 0) or biz is not None):
        scenario["libertyGrade"] = score["lenderGrades"].get("liberty")
        scenario["pepperTier"] = score["lenderGrades"].get("pepper")
        if truthy(bureau.get("score")):
            scenario["alexSoftScore"] = bureau["score"]  # proxy: Equifax OneScore for Alex's Comprehensive soft score
            scenario["bfsExperianScore"] = bureau["score"]  # proxy: Equifax score standing in for Experian CCR
        scenario["bfsAssetBacked"] = "yes" if housing == "owner" else "no"
        if biz is not None:
            # Liberty commercial grades are AAA/AA/A/B/C (no "+" grades); Pepper commercial Tier A needs property
            scenario["libertyGrade"] = nullish(_lookup({"A+": "A", "B+": "B"}, scenario["libertyGrade"]), scenario["libertyGrade"])
            if not truthy(biz.get("homeowner")) and scenario["pepperTier"] == "A":
                scenario["pepperTier"] = "B"
            if not truthy(biz.get("homeowner")) and biz["profilesComplete"] < biz["profilesRequired"]:
                assume("Property-backed guarantor", "no",
                       "Not every guarantor has finished their private profile — priced as non-property-backed until they do")
    return {"scenario": scenario, "assumptions": assumptions}


# ── 2. Check id → matrix row (concept) ────────────────────────────────────
def C(key: str, label: str, category: str) -> dict:  # noqa: N802
    return {"key": key, "label": label, "category": category}


CONCEPT = {
    "age": C("age", "Age", "Applicant"),
    "residency": C("residency", "Residency", "Applicant"), "residenceEvidence": C("residency", "Residency", "Applicant"),
    "licence": C("licence", "Driver licence", "Applicant"), "postcode": C("postcode", "Excluded postcode", "Applicant"),
    "email": C("contact", "Contact details", "Applicant"), "single": C("applicants", "Applicant structure", "Applicant"),
    "homeowner": C("housing", "Housing status", "Applicant"),
    "amount": C("amount", "Loan amount limits", "Loan & product"), "min": C("amount", "Loan amount limits", "Loan & product"),
    "cap": C("amount", "Loan amount limits", "Loan & product"), "baseAmount": C("amount", "Loan amount limits", "Loan & product"),
    "capBasis": C("amount", "Loan amount limits", "Loan & product"), "multiplePurpose": C("amount", "Loan amount limits", "Loan & product"),
    "term": C("term", "Loan term", "Loan & product"), "purpose": C("purpose", "Loan purpose", "Loan & product"),
    "origination": C("fees", "Broker / origination fee caps", "Loan & product"), "broker": C("fees", "Broker / origination fee caps", "Loan & product"),
    "brokerCap": C("fees", "Broker / origination fee caps", "Loan & product"), "feeBasis": C("fees", "Broker / origination fee caps", "Loan & product"),
    "balloon": C("balloon", "Balloon / residual", "Loan & product"),
    "income": C("income", "Minimum income", "Employment & income"), "net": C("income", "Minimum income", "Employment & income"),
    "benefits": C("incomeMix", "Income type / shading", "Employment & income"), "incomeMix": C("incomeMix", "Income type / shading", "Employment & income"),
    "incomeTreatment": C("incomeMix", "Income type / shading", "Employment & income"), "household": C("incomeMix", "Income type / shading", "Employment & income"),
    "employment": C("employment", "Employment & tenure", "Employment & income"), "probation": C("employment", "Employment & tenure", "Employment & income"),
    "directorship": C("employment", "Employment & tenure", "Employment & income"),
    "incomeDocs": C("incomeDocs", "Income evidence", "Employment & income"), "evidence": C("incomeDocs", "Income evidence", "Employment & income"),
    "score": C("score", "Credit score", "Credit & conduct"), "illion": C("score", "Credit score", "Credit & conduct"),
    "internal": C("score", "Credit score", "Credit & conduct"), "hardScore": C("score", "Credit score", "Credit & conduct"),
    "softReport": C("score", "Credit score", "Credit & conduct"), "rateBand": C("score", "Credit score", "Credit & conduct"),
    "noEnquiries": C("enquiries", "Credit enquiries", "Credit & conduct"), "timestamps": C("enquiries", "Credit enquiries", "Credit & conduct"),
    "recentLoans": C("enquiries", "Credit enquiries", "Credit & conduct"), "consumerDebt": C("enquiries", "Credit enquiries", "Credit & conduct"),
    "bankruptcy": C("bankruptcy", "Bankruptcy", "Credit & conduct"),
    "adverse": C("adverse", "Adverse credit", "Credit & conduct"), "credit": C("adverse", "Adverse credit", "Credit & conduct"),
    "creditInfringements": C("adverse", "Adverse credit", "Credit & conduct"), "CCR": C("adverse", "Adverse credit", "Credit & conduct"),
    "credit24": C("adverse", "Adverse credit", "Credit & conduct"), "currentArrears": C("adverse", "Adverse credit", "Credit & conduct"),
    "collections": C("adverse", "Adverse credit", "Credit & conduct"), "fileAge": C("adverse", "Adverse credit", "Credit & conduct"),
    "restrictedEvidence": C("adverse", "Adverse credit", "Credit & conduct"),
    "conduct": C("conduct", "Bank conduct", "Credit & conduct"), "gambling": C("conduct", "Bank conduct", "Credit & conduct"),
    "payday": C("conduct", "Bank conduct", "Credit & conduct"), "paydayDishonour": C("conduct", "Bank conduct", "Credit & conduct"),
    "SACC": C("conduct", "Bank conduct", "Credit & conduct"), "taxTransactions": C("conduct", "Bank conduct", "Credit & conduct"),
    "statements": C("statements", "Bank statements", "Credit & conduct"), "statementCoverage": C("statements", "Bank statements", "Credit & conduct"),
    "statementFreshness": C("statements", "Bank statements", "Credit & conduct"), "boarding": C("statements", "Bank statements", "Credit & conduct"),
    "ID": C("identity", "Identity evidence", "Credit & conduct"),
    "cashflow": C("lenderSvc", "Lender cashflow screen", "Serviceability"), "surplus": C("lenderSvc", "Lender cashflow screen", "Serviceability"),
    "servicing": C("lenderSvc", "Lender cashflow screen", "Serviceability"), "capacity": C("lenderSvc", "Lender cashflow screen", "Serviceability"),
    "assetAge": C("assetAge", "Asset age", "Security"), "endAge": C("assetAge", "Asset age", "Security"), "securityAge": C("assetAge", "Asset age", "Security"),
    "LVR": C("lvr", "Loan-to-value", "Security"), "LVRconflict": C("lvr", "Loan-to-value", "Security"), "financedLVR": C("lvr", "Loan-to-value", "Security"),
    "securityLVR": C("lvr", "Loan-to-value", "Security"), "negativeEquity": C("lvr", "Loan-to-value", "Security"),
    "purchaseBalance": C("lvr", "Loan-to-value", "Security"), "coverageConflict": C("lvr", "Loan-to-value", "Security"),
    "security": C("asset", "Security asset", "Security"), "securityValue": C("asset", "Security asset", "Security"),
    "securityType": C("asset", "Security asset", "Security"), "securityUse": C("asset", "Security asset", "Security"),
    "asset": C("asset", "Security asset", "Security"), "caravanGlass": C("asset", "Security asset", "Security"),
    "residence": C("asset", "Security asset", "Security"), "valuation": C("asset", "Security asset", "Security"),
    "PPSR": C("asset", "Security asset", "Security"), "insurance": C("asset", "Security asset", "Security"),
    "condition": C("asset", "Security asset", "Security"),
    "private": C("privateSale", "Private sale", "Security"), "privateSale": C("privateSale", "Private sale", "Security"),
}
CONFIRM = C("confirm", "Pricing, TMD & quote", "Lender confirmation")

_ID_PREFIX = re.compile(r"^[A-Z]+-")
_ID_SUFFIX = re.compile(r"-[0-9]+\Z")


def concept_of(cid: str) -> dict:
    suffix = _ID_SUFFIX.sub("", _ID_PREFIX.sub("", cid, count=1), count=1)
    # PARITY NOTE: JS indexes a plain object, so an id suffix such as "toString" would hit Object.prototype.
    return nullish(CONCEPT.get(suffix), CONFIRM)


# Precedence when several checks share a row.
RANK = {"fail": 5, "pending": 4, "review": 3, "pass": 2, "info": 1}


def map_check(c: dict) -> str:
    if c.get("kind") == "illustrative":
        return "review" if c.get("result") == "FAIL" else "info"
    if c.get("kind") == "review":
        return "review"
    return "pass" if c.get("result") == "PASS" else "fail" if c.get("result") == "FAIL" else "pending"


def source_label(c: dict) -> str:
    src = c.get("source")
    s = LM.SOURCES.get(src) if isinstance(LM.SOURCES, dict) and isinstance(src, str) else None
    doc = nullish(get(s, "title"), get(s, "file"), src)
    doc_s = prop_str(c, "source") if doc is None else js_str(doc)
    if truthy(c.get("section")):
        tail = f" · §{js_str(c['section'])}"
    elif c.get("page") is not None:
        tail = f" · p{js_str(c['page'])}"
    else:
        tail = ""
    return f"{doc_s}{tail}"


_VARIABLE = re.compile(r"variable", re.IGNORECASE)
_FIXED = re.compile(r"fixed", re.IGNORECASE)
_PROXY = re.compile(r"Liberty|Pepper|Alex Bank|Branded")
_NON_ID = re.compile(r"[^a-z0-9]+")


# ── 3. Matrix option → engine result ──────────────────────────────────────
def to_result(o: dict, idx: int, profile: dict, income: dict, all_: list, pricing_ctx: Any = None, biz: Any = None) -> dict:
    if pricing_ctx is None:
        pricing_ctx = {}
    lender_name = o["lender"]
    meta = LENDER_META.get(lender_name) if isinstance(lender_name, str) else None
    if meta is None:
        meta = {"abbr": lender_name[:3].upper(), "bg": "var(--accentg)"}
    same_lender = len([x for x in all_ if x.get("lender") == lender_name]) > 1
    product = o.get("product")
    variant = "Variable" if _VARIABLE.search(js_str(product)) else "Fixed" if _FIXED.search(js_str(product)) else None
    lender = {
        "id": _NON_ID.sub("-", f"{js_str(lender_name)}-{js_str(product)}".lower()),
        "name": lender_name,
        "displayName": f"{lender_name} {variant}" if same_lender and variant else lender_name,
        "abbr": f"{meta['abbr']}-{variant[0]}" if same_lender and variant else meta["abbr"],
        "product": product,
        "logo": nullish(meta.get("logo"), None), "logoBg": meta["bg"],
        "types": [nullish(variant, "Fixed")],
        "sla": "On assessment",
        "extraRepayments": "Per lender terms",
    }

    # Lender rules, grouped into matrix rows with their cited sources
    rows: dict[str, dict] = {}
    for c in o["checks"]:
        k = concept_of(c["id"])
        res = map_check(c)
        cur = rows.get(k["key"])
        if cur is None:
            cur = {"category": k["category"], "id": k["key"], "label": k["label"], "result": "info", "sources": []}
        if RANK[res] > RANK[cur["result"]]:
            cur["result"] = res
        cur["sources"].append({"id": c["id"], "label": c.get("label"), "result": c.get("result"), "kind": c.get("kind"),
                               "source": source_label(c)})
        rows[k["key"]] = cur

    def _join(xs: list, sep: str) -> str:
        return sep.join("" if x is None else js_str(x) for x in xs)

    rules = []
    if biz is not None and biz.get("directorCreditIndication", {}).get("declaredCount"):
        indication = biz["directorCreditIndication"]
        rules.append({"key":"director-credit-declared", "label":"Director Equifax indication",
                      "category":"Credit & conduct", "result":"pending", "house":True,
                      "policy":"Verify director bureau scores and exact lender score model",
                      "actual":str(indication["lowestScore"]) if indication["complete"] else "Incomplete director declarations",
                      "reason":"Customer supplied; preliminary commercial matching only", "sources":[]})
    for r in rows.values():
        if r["result"] == "fail":
            reason = _join([s["label"] for s in r["sources"] if s["result"] == "FAIL" and s["kind"] == "hard"], "; ")
        elif r["result"] == "pending":
            reason = "Data needed to test this rule"
        elif r["result"] == "review":
            reason = "Lender must confirm"
        else:
            reason = None
        rules.append({**r, "policy": _join([s["label"] for s in r["sources"]], " · "), "actual": "", "reason": reason})

    # Pricing: ONE predicted rate inside the lender's published band
    offer = None
    prediction = None
    score = pricing_ctx.get("score")
    if truthy(o.get("rate")) and truthy(o.get("costs")) and truthy(score):
        proxy = bool(_PROXY.search(js_str(lender_name)))
        prediction = predict_rate(lender=lender_name, product=product, band=o["rate"], score=score,
                                  quote_log=pricing_ctx.get("quoteLog"), proxy=proxy)
        hi = o["costs"][1]
        loan = profile["loan"]
        term = js_or(loan.get("termMonths"), 60)
        controls = pricing_ctx.get("controls")
        # Manager rate flex: discount only, never below the lender's published floor, not on blocked grades
        blocked = includes(CONTROLS["flexBlockedGrades"], score["grade"]["id"])
        flex_asked = 0 if blocked else js_max(0, js_min(CONTROLS["rateFlex"]["max"], nullish(get(controls, "rateFlex"), 0)))
        flex = js_round(js_min(flex_asked, prediction["rate"] - o["rate"][0]) * 100) / 100
        r = js_round((prediction["rate"] - flex) * 100) / 100
        brokerage = nullish(o.get("brokerageApplied"), get(controls, "brokerage"), 0)
        fees = o.get("fees")
        monthly_fee = nullish(get(fees, "monthly"), 0)
        balloon_amt = hi["principal"] * js_or(loan.get("balloonPct"), 0) / 100  # commercial only
        base = monthly_repayment(hi["principal"], r, term, balloon_amt)
        monthly = base + monthly_fee
        bench = COMPARISON_BENCHMARK["car" if truthy(loan.get("isAsset")) else "personal"]
        comp = comparison_rate(r, bench, nullish(get(fees, "establishment"), 0) + brokerage, monthly_fee)
        lo_b, hi_b = o["rate"][0], o["rate"][1]
        offer = {
            "rate": r, "rateLabel": f"{to_fixed(r, 2)}%", "band": o["rate"],
            "predictedRate": prediction["rate"], "flex": flex, "flexAsked": flex_asked,
            "flexLimited": ("grade" if blocked else "floor") if flex_asked > flex else None,
            "brokerage": brokerage, "brokerageAsked": nullish(get(controls, "brokerage"), brokerage),
            "brokerageCap": nullish(o.get("brokerageCap"), None),
            "bandLabel": f"{to_fixed(lo_b, 2)}%" if lo_b == hi_b else f"{to_fixed(lo_b, 2)}–{to_fixed(hi_b, 2)}%",
            "comp": comp, "compLabel": f"{to_fixed(comp, 2)}%",
            "compBasis": (f"Calculated at the predicted rate on the ASIC ${locale_en_au(bench['amount'])} / "
                          f"{js_str(div(bench['months'], 12))}-year benchmark with this lender's known fees"),
            "term": term, "monthly": monthly, "fortnightly": monthly * 12 / 26, "weekly": monthly * 12 / 52,
            "principal": hi["principal"], "upfront": hi.get("upfront"),
            "estFee": nullish(get(fees, "establishment"), None), "monthlyFee": nullish(get(fees, "monthly"), None),
            "etFee": nullish(get(fees, "earlyExit"), "See lender"),
            "totalCost": monthly * term + balloon_amt, "balloon": balloon_amt, "totalInterestFees": monthly * term + balloon_amt - loan["amount"],
            "stressMonthly": monthly_repayment(hi["principal"], r + OFFER["stressBuffer"], term, balloon_amt) + monthly_fee,
            "confidence": prediction["confidence"], "expectedError": prediction["expectedError"],
        }

    # House serviceability at the predicted rate + buffer on the financed amount
    if biz is not None:
        svc = assess_business_serviceability(biz, profile["loan"], offer["rate"] if offer else None,
                                             offer["principal"] if offer else None)
        rules.extend(business_house_rules(biz, svc, profile["loan"]))
    else:
        svc = assess_serviceability(profile, income, HOUSE, offer["rate"] if offer else None,
                                    offer["principal"] if offer else None)  # tested at predicted + buffer
        t = svc["thresholds"]

        def house(rid: str, label: str, policy: str, actual: Any, result: str, reason: Any) -> dict:
            return {"category": "Employment & income" if rid in ("variance", "payslips") else "Serviceability",
                    "id": rid, "label": label, "policy": policy, "actual": actual, "result": result, "reason": reason,
                    "house": True,
                    "sources": [{"label": policy, "result": result.upper(), "kind": "house", "source": "Unified house policy"}]}

        if svc["grossAnnual"] > 0 and offer:
            ok_s = ge(svc["surplus"], t["minSurplus"])
            rules.append(house(
                "h-surplus", "Monthly surplus (house)",
                f"≥ {aud(t['minSurplus'])} after tax, max(declared, HEM), rent, commitments & repayment at predicted rate + "
                f"{js_str(HOUSE['serviceability']['bufferPct'])}%",
                aud(svc["surplus"]),
                "pass" if ok_s else "fail",
                None if ok_s else f"Short by {aud(t['minSurplus'] - svc['surplus'])}/mo — max serviceable {aud(nullish(svc['maxLoan'], 0))}"))
            ok_n = ge(svc["nsr"], t["minNsr"])
            rules.append(house("h-nsr", "Net surplus ratio (house)", f"≥ {to_fixed(t['minNsr'], 2)}",
                               "—" if svc["nsr"] is None else to_fixed(svc["nsr"], 2),
                               "pass" if ok_n else "fail", None if ok_n else "Outgoings too high relative to net income"))
            ok_d = le(svc["dsr"], t["maxDsr"])
            rules.append(house("h-dsr", "Debt service ratio (house)", f"≤ {js_str(t['maxDsr'])}%",
                               f"{to_fixed(nullish(svc['dsr'], 0), 1)}%",
                               "pass" if ok_d else "review", None if ok_d else "High DSR — lender to confirm"))
        if income.get("status") == "unverified":
            rules.append(house("payslips", "Payslip verification (house)", "Payslips extracted & reconciled", "Not provided", "pending",
                               "Upload payslips"))
        elif income.get("variancePct") is not None:
            v = abs(income["variancePct"])
            V = HOUSE["income_variance"]  # noqa: N806
            rules.append(house(
                "variance", "Declared vs verified (house)", f"Variance ≤ {js_str(V['review'])}%", f"{to_fixed(income['variancePct'], 1)}%",
                "pass" if v <= V["review"] else "review" if v <= V["decline"] else "fail",
                None if v <= V["review"] else "Assessed on verified income — explain variance" if v <= V["decline"]
                else "Declared income not supported by payslips"))

    def count(res: str) -> int:
        return len([x for x in rules if x.get("result") == res])

    fails = count("fail")
    if truthy(fails) or truthy(o.get("failures")):
        decision = "decline"
    elif le(svc["grossAnnual"], 0):
        decision = "incomplete"
    elif offer:
        decision = "refer"
    else:
        decision = "quote"

    ranking = o.get("ranking")
    return {
        "lender": lender, "directorCreditIndication": biz.get("directorCreditIndication") if biz is not None else None, "rules": rules, "decision": decision, "offer": offer, "prediction": prediction, "svc": svc, "metrix": o,
        "approval": nullish(o.get("productFit"), o.get("knownPolicyFit"), 0),  # policy fit — NOT approval probability
        "score": None if truthy(get(ranking, "excluded")) else nullish(get(ranking, "score"), None),
        "pricing": {"tier": {"label": "Lender-assigned"}},
        "counts": {"pass": count("pass"), "refer": count("review"), "fail": fails, "pending": count("pending")},
        "failReasons": [f"{prop_str(r, 'label')}: {prop_str(r, 'reason')}" for r in rules if r.get("result") == "fail"],
        "referReasons": [f"{prop_str(r, 'label')}: {prop_str(r, 'reason')}" for r in rules
                         if r.get("result") == "review" and truthy(r.get("house"))],
        "conditions": unique(f"{prop_str(r, 'label')}: {prop_str(r, 'reason')}" for r in rules if r.get("result") == "pending"),
        "confirmations": o.get("unresolved"),
    }


# Screen the whole panel. Returns results in Lender Metrix ranking order.
# A lender whose ONLY hard failures are its brokerage/origination cap is re-run
# at that cap: the customer is charged the lender maximum instead of losing the lender.
FEE_CAP_CHECK = re.compile(r"(origination|broker)", re.IGNORECASE)
_CAP_NUM = re.compile(r"[0-9]{3,5}(?:\.[0-9]+)?")


def cap_from(label: str) -> Any:
    nums = [n for n in (to_number(x) for x in _CAP_NUM.findall(label.replace(",", ""))) if 300 <= n <= 5000]
    return js_max(nums) if nums else None


def apply_brokerage_caps(out: list, scenario: dict) -> list:
    asked = scenario.get("brokerFee")
    res = []
    for o in out:
        hard_fails = [c for c in o["checks"] if c.get("kind") == "hard" and c.get("result") == "FAIL"]
        fee_fails = [c for c in hard_fails if FEE_CAP_CHECK.search(js_str(c.get("id")))]
        if not fee_fails or len(fee_fails) != len(hard_fails):
            res.append({**o, "brokerageApplied": asked})
            continue
        cap = js_min([x for x in (cap_from(c.get("label")) for c in fee_fails) if truthy(x)])
        if not is_finite(cap) or cap >= to_number(asked):
            res.append({**o, "brokerageApplied": asked})
            continue
        try:
            rerun = LM.match({**scenario, "brokerFee": cap})
        except Exception:
            res.append({**o, "brokerageApplied": asked})
            continue
        same = next((x for x in rerun if x.get("lender") == o.get("lender") and x.get("product") == o.get("product")), None)
        res.append({**same, "brokerageApplied": cap, "brokerageCap": cap} if same is not None else {**o, "brokerageApplied": asked})
    return res


def evaluate_panel(profile: dict, income: dict, svc_base: Any, pricing_ctx: Any = None, biz: Any = None) -> dict:
    if pricing_ctx is None:
        pricing_ctx = {}
    sa = to_scenario(profile, income, svc_base, pricing_ctx.get("score"), pricing_ctx.get("controls"), biz, pricing_ctx.get("now"))
    scenario, assumptions = sa["scenario"], sa["assumptions"]
    if profile["loan"].get("financeStructure") in ("finance_lease", "hire_purchase") or not truthy(scenario.get("product")):
        return {"scenario": scenario, "assumptions": assumptions, "error": None, "noPolicy": True, "results": []}
    out: list = []
    error = None
    try:
        out = apply_brokerage_caps(LM.match(scenario), scenario)
    except Exception as e:  # JS: catch (e) { error = e.message }
        error = str(e)
    return {"scenario": scenario, "assumptions": assumptions, "error": error,
            "results": [to_result(o, i, profile, income, out, pricing_ctx, biz) for i, o in enumerate(out)]}


# Distinct lenders with an activated policy for a matrix product (for product cards).
_panel_cache: dict[Any, list] = {}


def panel_lenders(matrix_product: Any) -> list:
    if not truthy(matrix_product):
        return []
    if matrix_product not in _panel_cache:
        try:
            names = unique(o.get("lender") for o in LM.match({**DEFAULTS, "product": matrix_product}))
        except Exception:
            names = []
        _panel_cache[matrix_product] = names
    return _panel_cache[matrix_product]
