"""
What the customer's browser receives from an assessment.

The engines (app/engine, the decision of record) produce the full staff assessment:
every lender rule, house threshold, risk grade, rate build-up and decision log. The
customer journey only ever sees this projection of it:

  * their own answers, normalised (loan, applicant, employment, income, expenses,
    liabilities, business) — never the credit score, bank conduct or other people's data;
  * outcome figures (live lender estimates, priced cards, headline, serviceability
    summary, doc path), each projected through an explicit allow-list — never policy
    rules, thresholds beyond the published house minimum DSCR, the risk grade, policy-fit
    scores, rate contributions, rule counts, pricing controls (rate flex / locks) or the
    decision log. Approval likelihood is a band and a plain label; Anika's card note is
    rebuilt here from customer-safe facts;
  * never another party's private facts (e.g. a co-director's home ownership);
  * the repayment / comparison-rate estimate shown next to the legal disclosure.

Everything here is pure projection or disclosure maths (app/engine/finance.py) — no
credit logic. apps/web reads it as `CustomerAssessment` (contracts/api/openapi.json).

Every string the customer reads is customer copy (docs/CONTENT_STYLE.md: no dashes or hyphens,
plain words). The engines write for the credit team, so their text is never passed through:
app/services/customer_copy.py rebuilds it from the structured fields.
"""

from __future__ import annotations

import math
import re
from typing import Any

from app.engine import consolidation
from app.engine.benchmarks import COMPARISON_BENCHMARK
from app.engine.finance import comparison_rate, monthly_repayment, num
from app.engine.js import js_round
from app.engine.pricing.rate_policy import CONTROLS
from app.engine.reference import product_by_id
from app.services import customer_copy as copy

ESTIMATE_RATE = 5.95
FREQUENCIES = {"weekly": 52, "fortnightly": 26, "monthly": 12}


def _pick(d: Any, keys: tuple[str, ...]) -> dict[str, Any]:
    d = d if isinstance(d, dict) else {}
    return {k: d.get(k) for k in keys}


# ── the customer's own answers, normalised ──────────────────────────────────
_LOAN = ("product", "productLabel", "kind", "isAsset", "isBusiness", "purpose", "purposeLabel", "price", "deposit", "amount",
         "termMonths", "secured", "equipmentClass", "financeStructure", "gstOnPurchase", "vehiclePowertrain", "balloonPct", "balloon")  # fmt: skip
_APPLICANT = ("name", "firstName", "lastName", "age", "residency", "relationship", "isCouple", "jointApplicant", "joint",
              "dependants", "livingStatus", "livingLabel", "monthsAtAddress")  # fmt: skip
_EMPLOYMENT = ("types", "primaryType", "employer", "role", "currentTenureMonths", "historyMonths")
_EXPENSES = ("declaredMonthly", "householdMonthly", "sharePct", "shareBasis", "rentMonthly", "isRenter")
_LIABILITY = ("type", "label", "lender", "balance", "limit", "monthly", "rate", "consolidate")


def _profile(p: dict[str, Any]) -> dict[str, Any]:
    """Labels are customer wording looked up from ids (customer_copy), not the engine's staff labels."""
    income = p.get("income") or {}
    loan = _pick(p.get("loan"), _LOAN)
    loan.update(productLabel=copy.product_label(loan), purposeLabel=copy.purpose_label(loan))
    applicant = _pick(p.get("applicant"), _APPLICANT)
    applicant["livingLabel"] = copy.living_label(applicant.get("livingStatus"), applicant.get("livingLabel"))
    entries = []
    for e in income.get("entries") or []:
        entry = _pick(e, ("type", "label", "amount", "frequency", "annual"))
        entry["label"] = copy.income_label(entry)
        entries.append(entry)
    liabilities = []
    for x in p.get("liabilities") or []:
        li = _pick(x, _LIABILITY)
        li.update(label="HECS-HELP debt" if x.get("label") == "HECS-HELP debt" else copy.liability_label(li.get("type")), lender=copy.liability_lender(li.get("lender")))
        liabilities.append(li)
    return {
        "loan": loan,
        "applicant": applicant,
        "employment": _pick(p.get("employment"), _EMPLOYMENT),
        "income": {"entries": entries, "declaredAnnual": income.get("declaredAnnual")},
        "expenses": _pick(p.get("expenses"), _EXPENSES),
        "liabilities": liabilities,
    }


def _income(inc: dict[str, Any], employment: dict[str, Any]) -> dict[str, Any]:
    out = _pick(
        inc, ("status", "declaredWage", "declaredAnnual", "assessedAnnual", "payslipAnnual", "verifiedAnnual", "variancePct", "count")
    )
    # Labels and details are rebuilt from the verification's figures (customer_copy.income_checks).
    out["checks"] = copy.income_checks(inc, employment)
    return out


def _serviceability(a: dict[str, Any]) -> dict[str, Any] | None:
    """The household serviceability behind the headline (best lender, else the first priced one)."""
    if a.get("business"):
        return None
    results = a.get("results") or []
    r = a.get("best") or next((x for x in results if x.get("offer")), None) or (results[0] if results else None)
    s = (r or {}).get("svc")
    if not s:
        return None
    t = s.get("thresholds") or {}
    h = a.get("headline") or {}
    return {
        "grossMonthly": s.get("grossMonthly"),
        "netMonthly": s.get("netMonthly"),
        "surplus": s.get("surplus"),
        "surplusOk": (s.get("surplus") or 0) >= (t.get("minSurplus") or 0),
        "dsr": s.get("dsr"),
        "hem": s.get("hem"),
        "declaredLiving": s.get("declaredLiving"),
        "livingUsed": s.get("livingUsed"),
        "commitmentsMonthly": s.get("commitmentsMonthly"),
        "debtRepayments": h.get("debtRepayments"),
    }


_BIZ_PROFILE = ("structure", "entityName", "tradingName", "abn", "abnStatus", "abnMonths", "gstRegistered", "gstMonths",
                "lookedUp", "industry", "employees", "turnoverBand", "assetsTotal", "liabTotal", "existingMonthly",
                "refinanceBalance", "netPosition", "guarantors", "profilesRequired", "profilesComplete")  # fmt: skip
# Never `homeowner`: it is true when ANY guarantor's private profile says so (another person's data).
_FINANCIALS = ("provided", "turnover", "netProfit", "depreciation", "interestPaid", "addbacks", "ebitda", "yearsTrading",
               "financialYearEnd", "basLodged", "atoDebt", "atoPlan", "margin")  # fmt: skip
_DIRECTOR = ("id", "name", "role", "shareholding", "guarantor", "isApplicant", "status", "progress")

# Doc-path reasons that come from other parties' private profiles or internal credit cut-offs
# (the lender explains these to the guarantors themselves).
_PRIVATE_REASON = re.compile(r"property-backed|credit score|bureau|homeowner", re.I)


def _public_reasons(reasons: Any) -> list[str]:
    return [r for r in reasons or [] if isinstance(r, str) and not _PRIVATE_REASON.search(r)]


def _doc_path(dp: dict[str, Any], biz: dict[str, Any], loan: dict[str, Any]) -> dict[str, Any]:
    """The documentation path, with its explanation rebuilt from the business's own facts and the
    engine's reason codes (customer_copy), never another party's private facts."""
    reasons = dp.get("reasons") or {}
    low, lite = _public_reasons(reasons.get("low")), _public_reasons(reasons.get("lite"))
    pid = dp.get("id")
    return {
        "id": pid,
        "label": copy.DOC_PATH_LABEL.get(pid, dp.get("label")) if isinstance(pid, str) else dp.get("label"),
        "evidence": copy.evidence(dp.get("evidence") or []),
        "why": copy.doc_path_why(pid, biz, loan, lite),
        "upgrade": copy.doc_path_upgrade(pid, biz, low, lite),
    }


def _business(biz: dict[str, Any] | None, loan: dict[str, Any]) -> dict[str, Any] | None:
    if not biz:
        return None
    b, s = biz.get("profile") or {}, biz.get("svc") or {}
    min_dscr = (s.get("thresholds") or {}).get("minDscr")
    profile = _pick(b, _BIZ_PROFILE)
    profile.update(employees=copy.no_dash_range(profile.get("employees")), turnoverBand=copy.no_dash_range(profile.get("turnoverBand")))
    profile["financials"] = _pick(b.get("financials"), _FINANCIALS)
    # Directors: status only — never another director's private summary.
    profile["directors"] = [_pick(d, _DIRECTOR) for d in b.get("directors") or []]
    svc = _pick(
        s,
        (
            "mode",
            "ebitda",
            "turnover",
            "netMonthly",
            "commitmentsMonthly",
            "totalOutgoings",
            "assessmentRate",
            "surplus",
            "dscr",
            "maxLoan",
        ),
    )
    svc["docPath"] = _doc_path(s.get("docPath") or {}, b, loan)
    svc["lowDocReasons"] = [copy.sentence_start(r) for r in copy.doc_reasons(_public_reasons((s.get("lowDoc") or {}).get("reasons")))]
    svc["minDscr"] = min_dscr
    svc["dscrOk"] = s.get("dscr") is not None and min_dscr is not None and s["dscr"] >= min_dscr
    return {"profile": profile, "svc": svc}


# ── lenders: explicit allow-lists, customer-safe wording ────────────────────
# Approval-likelihood band → what the customer reads (no percentage, no basis: those are
# built from the policy fit, the risk grade and data completeness).
LIKELIHOOD_LABEL = {"high": "Strong chance", "medium": "Good chance", "low": "Possible", "unlikely": "Less likely"}


def _likelihood(lk: Any) -> dict[str, Any] | None:
    band = lk.get("band") if isinstance(lk, dict) else None
    return {"band": band, "label": LIKELIHOOD_LABEL[band]} if band in LIKELIHOOD_LABEL else None


def _fit_label(fit: Any) -> str | None:
    """Coarse description of how well the application matches the lender's published policy."""
    if not isinstance(fit, int | float) or isinstance(fit, bool):
        return None
    return "Strong fit" if fit >= 60 else "Good fit" if fit >= 40 else "Partial fit"


# Engine strengths that are safe (and useful) for the customer, reworded; everything else is dropped.
_REASONS = {
    "Lowest total cost at predicted rates": "Lowest estimated total cost",
    "Lowest predicted rate on the panel": "Lowest estimated rate on our panel",
    "Declared income supported by payslips": "Your income is backed by your payslips",
    "Employment tenure within documented policy": "Your time in your job suits this lender",
}

# Lender documentation requirements (Lender Metrix) by type → plain English list. Internal
# items (soft credit report, quote evidence, signed consents, ownership checks) are omitted.
_DOCUMENTS = {
    "id": "Photo ID (driver licence or passport)",
    "income": "Proof of income, such as recent payslips",
    "statements": "Recent bank statements",
    "asset": "Details of the vehicle or asset (invoice or seller details)",
    "insurance": "Comprehensive insurance before settlement",
    "business": "Business documents, such as your ABN details and financial statements or BAS",
}


def _documents(result: dict[str, Any] | None, business: dict[str, Any] | None) -> list[str]:
    if business:
        return list(business["svc"]["docPath"]["evidence"])
    docs = ((result or {}).get("metrix") or {}).get("documentation") or []
    out: list[str] = []
    for d in docs:
        label = _DOCUMENTS.get(d.get("type")) if d.get("requirement") == "required" else None
        if label and label not in out:
            out.append(label)
    return out


_CARD = ("id", "displayName", "abbr", "logo", "logoBg", "product", "best", "rate", "rateNum", "comp", "compNum", "weekly",
         "totalRepayNum", "term", "loanTerm", "balloon", "principal", "totalCost", "brokFee", "brokerageNum", "brokerageNote",
         "estFee", "estFeeNum", "monthlyFee", "monthlyFeeNum", "etFee", "types", "extraRepayments", "sla")  # fmt: skip
_LIVE = ("id", "displayName", "product", "abbr", "logo", "logoBg", "rate", "band", "monthly", "term", "comp", "compBasis",
         "brokerage", "estFee", "monthlyFee", "principal", "balloon", "totalCost")  # fmt: skip
_HEADLINE = ("grossMonthly", "netMonthly", "surplus", "dsr", "debtRepayments", "matches", "panel", "status")


def _benchmark_pricing(loan, term, principal, balloon, brokerage, establishment, account_fee):
    monthly = monthly_repayment(num(principal), ESTIMATE_RATE, num(term), num(balloon)) + num(account_fee) if term else 0
    bench = COMPARISON_BENCHMARK["car" if loan.get("isAsset") else "personal"]
    return monthly, comparison_rate(ESTIMATE_RATE, bench, num(brokerage) + num(establishment), num(account_fee))


def _price_order(row):
    return (num(row.get("rateNum", row.get("rate"))), num(row.get("monthly")), num(row.get("totalCost")), row.get("id") or "")


def _starting_price(result, loan):
    offer = result.get("offer") or {}
    matrix = result.get("metrix") or {}
    band = offer.get("band") or matrix.get("rate") or []
    term = loan.get("termMonths")
    amount = num(loan.get("amount"))
    if not band or not term or amount <= 0:
        return {}
    rate = min(band)
    fees = matrix.get("fees") or {}
    brokerage = offer.get("brokerage", matrix.get("brokerageApplied"))
    establishment = offer.get("estFee", fees.get("establishment"))
    account_fee = offer.get("monthlyFee", fees.get("monthly"))
    principal = offer.get("principal") or amount + num(brokerage) + num(establishment)
    balloon = offer.get("balloon", principal * num(loan.get("balloonPct")) / 100)
    monthly = monthly_repayment(principal, rate, term, balloon) + num(account_fee)
    bench = COMPARISON_BENCHMARK["car" if loan.get("isAsset") else "personal"]
    comp = comparison_rate(rate, bench, num(brokerage) + num(establishment), num(account_fee))
    return dict(rate=rate, comp=comp, monthly=monthly, weekly=monthly * 12 / 52,
                term=term, termLabel=copy.term_label(term), brokerage=brokerage, estFee=establishment,
                monthlyFee=account_fee, principal=principal, balloon=balloon,
                totalCost=monthly * term + balloon, compBasis=copy.comparison_basis(loan),
                exitFee=copy.exit_fee(offer.get("etFee", fees.get("earlyExit"))))


_OPTION_KEYS = ("id", "displayName", "abbr", "logo", "logoBg", "product", "decision", "budget", "rate", "comp", "monthly", "weekly",
                "term", "termLabel", "brokerage", "estFee", "monthlyFee", "principal", "balloon", "totalCost", "compBasis", "exitFee")


def _complete_option(option):
    """Every other option carries the same keys (null when the lender publishes no starting price)."""
    return {key: option.get(key) for key in _OPTION_KEYS}


def _card_budget(result, loan):
    """Expose only the indicative monthly balance and label from this product's assessment."""
    service = (result or {}).get("svc") or {}
    if not (result and result.get("offer") and loan.get("termMonths") and num(loan.get("amount")) > 0):
        return None
    if service.get("business"):
        ready = service.get("mode") == "dscr"
    else:
        ready = num(service.get("grossAnnual")) > 0 and service.get("assessmentRate") is not None
    balance = service.get("surplus")
    if not ready or not isinstance(balance, (int, float)) or not math.isfinite(balance):
        return None
    thresholds = service.get("thresholds") or {}
    ratio = service.get("dscr") if service.get("business") else service.get("nsr")
    minimum_ratio = thresholds.get("minDscr") if service.get("business") else thresholds.get("minNsr")
    if balance < 0:
        status = "shortfall"
    elif balance <= (thresholds.get("minSurplus") or 0) or (minimum_ratio is not None and (ratio is None or ratio < minimum_ratio)):
        status = "tight"
    else:
        status = "surplus"
    return {"monthlyBalance": balance, "status": status}


def _cards(a: dict[str, Any], business: dict[str, Any] | None) -> list[dict[str, Any]] | None:
    cards = a.get("cards")
    if cards is None:
        return None
    loan = (a.get("profile") or {}).get("loan") or {}
    results = {((r.get("lender") or {}).get("id")): r for r in a.get("results") or []}
    out = []
    for c in cards:
        r = results.get(c.get("id"))
        offer = (r or {}).get("offer") or {}
        monthly, comp = offer.get("monthly", c.get("totalRepayNum")), c.get("compNum")
        card = _pick(c, _CARD)
        starting = _starting_price(r or {}, loan)
        rate = starting.get("rate", c.get("rateNum"))
        monthly = starting.get("monthly", monthly)
        comp = starting.get("comp", comp)
        card.update(
            product=copy.product_name(c.get("product"), loan),
            etFee=copy.exit_fee(c.get("etFee")),
            estFee=copy.fee_text(c.get("estFee")),
            monthlyFee=copy.fee_text(c.get("monthlyFee")),
            brokerageNote=copy.brokerage_note((r or {}).get("offer") or {}, ((r or {}).get("lender") or {}).get("name")),
            extraRepayments=copy.EXTRA_REPAYMENTS,
            sla=copy.decision_time(c.get("sla")),
            likelihood=_likelihood(c.get("likelihood")),
            fitLabel=_fit_label(c.get("approval")),
            budget=_card_budget(r, loan),
            reasons=[_REASONS[x] for x in c.get("reasons") or [] if x in _REASONS and not x.startswith("Lowest")],
            documents=_documents(r, business),
            anikaMessage="This illustration uses the lender’s starting rate and the fees shown. The lender confirms your actual rate and fees.",
            aboveLowest=None, lowestNote=None,
            rate=f"{rate:.2f}%", rateNum=rate, comp=f"{comp:.2f}%" if comp is not None else c.get("comp"), compNum=comp,
            monthly=monthly, weekly=monthly * 12 / 52, totalRepayNum=js_round(monthly),
            totalCost=monthly * num(c.get("term")) + num(c.get("balloon")),
            termLabel=copy.term_label(c.get("term")),
        )
        out.append(card)
    out.sort(key=_price_order)
    for index, card in enumerate(out):
        card["best"] = index == 0
    return out


# Product coverage from the supplied draft policy catalogue. Pricing and eligibility
# remain with the active commercial rules until these catalogue policies are verified.
_COMMERCIAL_CATALOGUE = {'commercial.vehicle.light': [{'id': 'angle_finance', 'displayName': 'Angle Finance', 'abbr': 'ANG', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'azora', 'displayName': 'Azora', 'abbr': 'AZO', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'branded_financial', 'displayName': 'Branded Financial Services', 'abbr': 'BRA', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'capital_finance', 'displayName': 'Capital Finance', 'abbr': 'CAP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'dynamoney', 'displayName': 'Dynamoney', 'abbr': 'DYN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'flexicommercial', 'displayName': 'flexicommercial', 'abbr': 'FLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'liberty', 'displayName': 'Liberty', 'abbr': 'LIB', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'metro_finance', 'displayName': 'Metro Finance', 'abbr': 'MET', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'moneyme', 'displayName': 'MONEYME', 'abbr': 'MON', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'pepper', 'displayName': 'Pepper Money', 'abbr': 'PEP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'plenti', 'displayName': 'Plenti', 'abbr': 'PLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'resimac_asset_finance', 'displayName': 'Resimac Asset Finance (RAF)', 'abbr': 'RES', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}], 'commercial.vehicle.medium': [{'id': 'angle_finance', 'displayName': 'Angle Finance', 'abbr': 'ANG', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'azora', 'displayName': 'Azora', 'abbr': 'AZO', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'capital_finance', 'displayName': 'Capital Finance', 'abbr': 'CAP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'dynamoney', 'displayName': 'Dynamoney', 'abbr': 'DYN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'flexicommercial', 'displayName': 'flexicommercial', 'abbr': 'FLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'metro_finance', 'displayName': 'Metro Finance', 'abbr': 'MET', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'pepper', 'displayName': 'Pepper Money', 'abbr': 'PEP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'plenti', 'displayName': 'Plenti', 'abbr': 'PLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'resimac_asset_finance', 'displayName': 'Resimac Asset Finance (RAF)', 'abbr': 'RES', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}], 'commercial.vehicle.heavy': [{'id': 'angle_finance', 'displayName': 'Angle Finance', 'abbr': 'ANG', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'azora', 'displayName': 'Azora', 'abbr': 'AZO', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'capital_finance', 'displayName': 'Capital Finance', 'abbr': 'CAP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'dynamoney', 'displayName': 'Dynamoney', 'abbr': 'DYN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'flexicommercial', 'displayName': 'flexicommercial', 'abbr': 'FLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'metro_finance', 'displayName': 'Metro Finance', 'abbr': 'MET', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'pepper', 'displayName': 'Pepper Money', 'abbr': 'PEP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'plenti', 'displayName': 'Plenti', 'abbr': 'PLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'resimac_asset_finance', 'displayName': 'Resimac Asset Finance (RAF)', 'abbr': 'RES', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}], 'commercial.equipment.primary': [{'id': 'angle_finance', 'displayName': 'Angle Finance', 'abbr': 'ANG', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'azora', 'displayName': 'Azora', 'abbr': 'AZO', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'capital_finance', 'displayName': 'Capital Finance', 'abbr': 'CAP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'dynamoney', 'displayName': 'Dynamoney', 'abbr': 'DYN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'flexicommercial', 'displayName': 'flexicommercial', 'abbr': 'FLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'metro_finance', 'displayName': 'Metro Finance', 'abbr': 'MET', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'pepper', 'displayName': 'Pepper Money', 'abbr': 'PEP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'resimac_asset_finance', 'displayName': 'Resimac Asset Finance (RAF)', 'abbr': 'RES', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}], 'commercial.equipment.secondary': [{'id': 'angle_finance', 'displayName': 'Angle Finance', 'abbr': 'ANG', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'azora', 'displayName': 'Azora', 'abbr': 'AZO', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'capital_finance', 'displayName': 'Capital Finance', 'abbr': 'CAP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'dynamoney', 'displayName': 'Dynamoney', 'abbr': 'DYN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'flexicommercial', 'displayName': 'flexicommercial', 'abbr': 'FLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'metro_finance', 'displayName': 'Metro Finance', 'abbr': 'MET', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'pepper', 'displayName': 'Pepper Money', 'abbr': 'PEP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'resimac_asset_finance', 'displayName': 'Resimac Asset Finance (RAF)', 'abbr': 'RES', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}], 'commercial.equipment.tertiary': [{'id': 'angle_finance', 'displayName': 'Angle Finance', 'abbr': 'ANG', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'capital_finance', 'displayName': 'Capital Finance', 'abbr': 'CAP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'dynamoney', 'displayName': 'Dynamoney', 'abbr': 'DYN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'flexicommercial', 'displayName': 'flexicommercial', 'abbr': 'FLE', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'metro_finance', 'displayName': 'Metro Finance', 'abbr': 'MET', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'pepper', 'displayName': 'Pepper Money', 'abbr': 'PEP', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}, {'id': 'resimac_asset_finance', 'displayName': 'Resimac Asset Finance (RAF)', 'abbr': 'RES', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}], 'commercial.unsecured': [{'id': 'banjo', 'displayName': 'Banjo', 'abbr': 'BAN', 'logo': None, 'logoBg': None, 'product': None, 'decision': 'policy_review'}]}


def _commercial_catalogue(loan, results):
    product = loan.get("product")
    if loan.get("financeStructure") in ("finance_lease", "hire_purchase"):
        return []
    if product == "equipment":
        asset_class = loan.get("equipmentClass") or "primary"
        route = f"commercial.equipment.{asset_class}"
        label = "Equipment finance"
    elif product == "bizvehicle":
        asset_class = loan.get("equipmentClass")
        route = f"commercial.equipment.{asset_class}" if asset_class in ("secondary", "tertiary") else "commercial.vehicle.light"
        label = "Business vehicle finance"
    elif product == "bizunsecured":
        route = "commercial.unsecured"
        label = "Unsecured business finance"
    else:
        return []
    active_names = {r["lender"]["name"].casefold() for r in results}
    return [{**row, "product": label} for row in _COMMERCIAL_CATALOGUE.get(route, [])
            if row["displayName"].casefold() not in active_names]


def _live(a: dict[str, Any]) -> dict[str, Any] | None:
    live = a.get("live")
    if not isinstance(live, dict):
        return None
    loan = (a.get("profile") or {}).get("loan") or {}
    results = {r["lender"]["id"]: r for r in a.get("results") or []}
    lenders = []
    for x in live.get("lenders") or []:
        lender = _pick(x, _LIVE)
        monthly = num(x.get("monthly"))
        lender.update(
            product=copy.product_name(x.get("product"), loan),
            band=copy.no_dash_range(x.get("band")),
            decision=x.get("decision"),
            aboveLowest=None, lowestNote=None,
            exitFee=copy.exit_fee(x.get("exitFee")),
            totalCost=monthly * num(x.get("term")) + num(x.get("balloon")),
            compBasis=copy.comparison_basis(loan),
            likelihood=_likelihood(x.get("likelihood")),
            fitLabel=_fit_label(x.get("fit")),
            budget=_card_budget(results.get(x.get("id")), loan),
            # Weekly from the same monthly figure (account fees included), so both always agree.
            weekly=monthly * 12 / 52,
            termLabel=copy.term_label(x.get("term")),
        )
        starting = _starting_price(results.get(x.get("id"), {}), loan)
        if starting:
            lender.update(starting)
            lenders.append(lender)
    lenders.sort(key=lambda row: (row["decision"] != "refer", *_price_order(row)))
    priced_ids = {lender["id"] for lender in lenders}
    return {
        "lenders": lenders,
        "otherOptions": [_complete_option(x) for x in [
            {
                **_pick(result["lender"], ("id", "displayName", "abbr", "logo", "logoBg")),
                "product": copy.product_name(result["lender"].get("product"), loan),
                "decision": result.get("decision"),
                "budget": _card_budget(result, loan),
                **_starting_price(result, loan),
            }
            for result in a.get("results") or []
            if result.get("decision") in ("incomplete", "quote", "decline", "refer")
            and result["lender"]["id"] not in priced_ids
        ] + _commercial_catalogue(loan, a.get("results") or [])],
        "quoteOnly": [q for q in live.get("quoteOnly") or [] if isinstance(q, str)],
        "outside": live.get("outside") or 0,
        "completeness": live.get("completeness") or 0,
    }


# ── repayment & comparison-rate disclosure ──────────────────────────────────
def repayment_estimate(state: dict[str, Any], a: dict[str, Any]) -> dict[str, Any]:
    product = product_by_id(state.get("loanType"))
    business = str(product["kind"]).startswith("commercial")
    is_asset = product["kind"] in ("asset", "commercial-asset")
    amount = max(0.0, num(state.get("loanAmount")) - num(state.get("deposit"))) if is_asset else num(state.get("loanAmount"))
    if product["id"] in ("bizvehicle", "equipment") and state.get("directorPropertyOwner") is False:
        amount = max(0, num(state.get("loanAmount")) - js_round(num(state.get("loanAmount")) * 20) / 100)
    term = num(state.get("loanTerm")) or None
    candidates = [row for row in (_live(a) or {}).get("lenders") or []
                  if row.get("decision") == "refer" and term and row.get("term") == term]
    best = min(candidates, key=_price_order, default={})
    rate = best.get("rate", ESTIMATE_RATE)
    brokerage = best.get("brokerage")
    if brokerage is None:
        configured = (state.get("pricingControls") or {}).get("brokerage")
        brokerage = num(configured) if configured is not None else CONTROLS["brokerage"]["default"]
    establishment, account_fee = best.get("estFee"), best.get("monthlyFee")
    principal = best.get("principal") or (amount + brokerage if amount > 0 else 0)
    balloon_pct = min(30, max(0, num(state.get("balloonPct")))) if business and is_asset and term and 12 <= term <= 60 else 0
    balloon = best.get("balloon") or principal * balloon_pct / 100
    monthly, comp = _benchmark_pricing({"isAsset": is_asset}, term, principal, balloon, brokerage, establishment, account_fee)
    if best:
        monthly, comp = best["monthly"], best["comp"]
    return {
        "business": business, "secured": is_asset or state.get("securityType") == "secured",
        "amount": amount, "termMonths": term, "termLabel": copy.term_label(term),
        "compBench": dict(COMPARISON_BENCHMARK["car" if is_asset else "personal"]),
        "predicted": bool(best), "lender": best.get("displayName"), "aboveLowest": None, "lowestNote": None, "rate": rate, "comp": comp,
        "brokerage": brokerage, "estFee": establishment, "monthlyFee": account_fee, "balloon": balloon,
        "repayments": {frequency: monthly * 12 / periods for frequency, periods in FREQUENCIES.items()},
    }


# ── what could help when no lender fits ─────────────────────────────────────
_AMOUNT_RX = re.compile(r"\$([\d,]+)")
_TERM_RX = re.compile(r"(\d+) months")


def _what_ifs(a: dict[str, Any], state: dict[str, Any] | None) -> list[dict[str, Any]]:
    """The engine's what-if scenarios that would let at least one lender fit, as changes the customer can
    try (each a patch to their own answers and the screen it's on). Nothing is promised: every lender
    still assesses the application."""
    rec = a.get("recommendation") or {}
    if rec.get("status") != "no_match" or a.get("noPolicy") or a.get("business"):
        return []
    profile = a.get("profile") or {}
    loan = profile.get("loan") or {}
    applicant = profile.get("applicant") or {}
    st = state or {}
    is_asset = bool(loan.get("isAsset"))
    deposit = num(st.get("deposit")) if is_asset else 0
    financed = num(loan.get("amount"))
    out: list[dict[str, Any]] = []

    def add(kind: str, sc: dict[str, Any] | None, screen: str, patch: dict[str, Any], *, consolidate: bool = False, **text: Any) -> None:
        title, detail = copy.what_if_text(kind, sc or {}, **text)
        out.append({
            "id": kind, "title": title, "detail": detail, "lenders": int((sc or {}).get("count") or 0) if sc else None,
            "screen": screen, "consolidateDebts": consolidate,
            "patch": {"loanAmount": patch.get("loanAmount"), "deposit": patch.get("deposit"), "loanTerm": patch.get("loanTerm"),
                      "jointApplicant": patch.get("jointApplicant")},
        })  # fmt: skip

    for sc in rec.get("scenarios") or []:
        if not isinstance(sc, dict) or not sc.get("count"):
            continue
        sid, label = sc.get("id"), str(sc.get("label") or "")
        if sid == "amount" and (m := _AMOUNT_RX.search(label)):
            target = num(m.group(1))
            add("amount", sc, "loandetails", {"loanAmount": js_round(target + deposit)}, amount=target)
            if is_asset and financed > target:
                extra = js_round(financed - target)
                add("deposit", sc, "loandetails", {"deposit": js_round(deposit + extra)}, amount=target, deposit_extra=extra,
                    noun=product_by_id(loan.get("product")).get("noun") if loan.get("product") else None)
        elif sid == "term" and (m := _TERM_RX.search(label)):
            months = int(m.group(1))
            add("term", sc, "loandetails", {"loanTerm": months}, term=months)
        elif sid == "consolidate" and not is_asset:  # paying out debts belongs with a personal loan, not a vehicle's price
            debts = [li for li in profile.get("liabilities") or []
                     if not li.get("consolidate") and li.get("type") != "homeloan" and num(li.get("balance")) > 0]  # fmt: skip
            payout = sum(num(li.get("balance")) for li in debts)
            amount = max(financed, payout) if loan.get("purpose") == "debt" else financed + payout
            add("consolidate", sc, "liabilities", {"loanAmount": js_round(amount + deposit) if amount != financed else None},
                consolidate=True, amount=amount if amount != financed else None, debts=debts)
    # Not tested by the engines (a joint applicant's income isn't known yet), so no lender count.
    if is_asset and applicant.get("isCouple") and not applicant.get("jointApplicant"):
        add("joint", None, "profile", {"jointApplicant": True})
    return out


# ── the view ────────────────────────────────────────────────────────────────
def customer_view(a: dict[str, Any], state: dict[str, Any] | None = None) -> dict[str, Any]:
    """Project a full (JSON) assessment to what the customer may see. `state` is the hardened
    journey state the assessment ran on (needed for the repayment disclosure)."""
    rec = a.get("recommendation") or {}
    business = _business(a.get("business"), (a.get("profile") or {}).get("loan") or {})
    return {
        "ranAt": a.get("ranAt"),
        "policyVersion": a.get("policyVersion"),
        "engine": "python",
        # Rebuilt in customer words from the structured recommendation (customer_copy).
        "recommendation": {
            "status": rec.get("status"),
            "headline": copy.headline(a),
            "suggestion": copy.suggestion(a),
            "conditions": copy.conditions(a),
            "whatIfs": _what_ifs(a, state),
        },
        # Published rates (public): the panel's lowest floor for this product, as at the matrix's sources date.
        "marketLow": None,
        # Explicit allow-lists: never the policy-fit basis, rate build-up, rule counts, rate flex or locks.
        "live": _live(a),
        "cards": _cards(a, business),
        "headline": _pick(a["headline"], _HEADLINE) if isinstance(a.get("headline"), dict) else None,
        "noPolicy": a.get("noPolicy"),
        "counts": {
            "panel": len(a.get("results") or []),
            "matches": len(a.get("eligible") or []),
            "declined": len(a.get("declined") or []),
            "quoteRequired": len(a.get("quoteRequired") or []),
        },
        "profile": _profile(a.get("profile") or {}),
        "income": _income(a.get("income") or {}, (a.get("profile") or {}).get("employment") or {}),
        "serviceability": _serviceability(a),
        "business": business,
        # Anika's debt consolidation calculation: the customer's own debts and loan amount, nothing internal.
        "consolidation": consolidation.summary(state) if state is not None else None,
        "repayment": repayment_estimate(state, a) if state is not None and (a.get("profile") or {}).get("loan", {}).get("product") != "novated" and (a.get("profile") or {}).get("loan", {}).get("financeStructure") not in ("finance_lease", "hire_purchase") else None,
    }
