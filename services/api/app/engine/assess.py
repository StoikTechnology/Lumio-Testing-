"""
ASSESSMENT ORCHESTRATOR (the only implementation — ported from the retired TypeScript engine/assess.ts)
One call — run_assessment(state, now) — takes the live journey state and runs the
full backend pipeline:

  1. build_applicant_profile   normalise what the customer entered
  2. verify_income             cross-check declared income vs Anika payslip extraction
  3. Lender Metrix             real lender policy matrix — cited checks, rate bands,
                               fees, lifetime cost, weighted ranking
     + house checks            income verification & serviceability (Unified policy)
  4. recommend                 shortlist, offer, rationale, conditions, what-if fixes

Lender Metrix never estimates approval probability. The customer-facing
"approval likelihood" is a labelled, rules-based Anika estimate
(pricing/approval_estimate.py) until outcome data allows calibration. Every
shortlisted option still needs lender assessment and a current quote.
"""

from __future__ import annotations

import re
import time
from datetime import datetime
from typing import Any

from ._compat import div, ge, gt, lt, prop_str
from .applicant_profile import build_applicant_profile, build_inputs_ledger
from .benchmarks import TAX_YEAR
from .business import BUSINESS_HOUSE, assess_business_serviceability, build_business_profile, score_business
from .dates import to_iso
from .finance import aud
from .income_verification import verify_income
from .js import INF, get, includes, js_max, js_min, js_or, js_round, js_sorted, js_str, nullish, to_fixed, truthy, unique
from .lender_metrix.adapter import HOUSE, MATRIX_VERSION, evaluate_panel
from .pricing.approval_estimate import APPROVAL_ESTIMATE, estimate_approval
from .pricing.rate_policy import CONTROLS, OFFER, RATE_POLICY_VERSION
from .pricing.rate_predictor import describe_grade, score_applicant
from .reference import flow_screens, screen_index
from .serviceability import assess_serviceability

POLICY_VERSION = MATRIX_VERSION


def is_eligible(r: dict) -> bool:
    return r.get("decision") == "refer" and truthy(r.get("offer"))


def _join(xs: list, sep: str) -> str:
    """arr.join(sep): null/undefined print as ''."""
    return sep.join("" if x is None else js_str(x) for x in xs)


def _fixed_opt(v: Any, d: int) -> str:
    """`${v?.toFixed(d)}`"""
    return "undefined" if v is None else to_fixed(v, d)


def _s(n: int, one: str = "", many: str = "s") -> str:
    return one if n == 1 else many


# WHAT-IF: re-screen tweaked copies of the profile to find a workable fix.
def what_if(profile: dict, income: dict, svc_base: dict, base_results: list, pricing_ctx: dict, biz: Any = None,
            bureau_score: Any = None) -> list:
    def rescore(p: dict) -> dict:
        if biz is not None:
            return score_business(p, biz, assess_business_serviceability(biz, p["loan"], None), bureau_score)
        return score_applicant(p, income, assess_serviceability(p, income, HOUSE, None))

    def run(p: dict) -> list:
        return [r for r in evaluate_panel(p, income, svc_base, {**pricing_ctx, "score": rescore(p)}, biz)["results"] if is_eligible(r)]

    def clone(patch: dict) -> dict:
        return {**profile, **patch, "loan": {**profile["loan"], **js_or(patch.get("loan"), {})}}

    out = []
    loan = profile["loan"]

    consolidable = [] if biz is not None else [
        li for li in profile["liabilities"]
        if not truthy(li.get("consolidate")) and li.get("type") != "homeloan" and gt(li.get("balance"), 0)
    ]
    if consolidable:
        payout: Any = 0
        for li in consolidable:
            payout = payout + li["balance"]
        amount = js_max(loan["amount"], payout) if loan.get("purpose") == "debt" else loan["amount"] + payout
        n = len(consolidable)
        changed = f" — loan becomes {aud(amount)}" if amount != loan["amount"] else ""
        out.append({
            "id": "consolidate", "label": f"Consolidate {n} existing debt{'s' if n > 1 else ''} ({aud(payout)})",
            "detail": f"{_join([li.get('label') for li in consolidable], ', ')} paid out by this loan{changed}",
            "eligible": run(clone({
                "liabilities": [{**li, "consolidate": True} if any(li is c for c in consolidable) else li for li in profile["liabilities"]],
                "loan": {"amount": amount},
            })),
        })
    if js_or(loan.get("termMonths"), 60) < 84:
        out.append({"id": "term", "label": "Extend term to 84 months", "detail": "Lower repayment improves surplus",
                    "eligible": run(clone({"loan": {"termMonths": 84}}))})
    caps = [v for v in (js_or(r["svc"].get("maxLoan"), 0) for r in base_results) if v >= 2000]
    if caps:
        amount = js_max(caps)
        if amount < loan["amount"]:
            out.append({"id": "amount", "label": f"Reduce loan to {aud(amount)}",
                        "detail": "Highest amount the house serviceability check supports at the current term",
                        "eligible": run(clone({"loan": {"amount": amount}}))})
    mapped = [{**o, "count": len(o["eligible"]), "lenders": [r["lender"]["displayName"] for r in o["eligible"]]} for o in out]
    return js_sorted(mapped, lambda a, b: b["count"] - a["count"])


def strengths(r: dict) -> list:
    s = r["svc"]
    out = []

    def ok(rid: str) -> bool:
        return any(x.get("id") == rid and x.get("result") == "pass" for x in r["rules"])

    if ge(get(r, "rank", "cost"), 99):
        out.append("Lowest total cost at predicted rates")
    if ge(get(r, "rank", "rate"), 99):
        out.append("Lowest predicted rate on the panel")
    if truthy(get(r, "offer", "confidence")):
        o = r["offer"]
        out.append(f"Rate confidence {o['confidence']['label'].split(' ')[0].lower()} (±{to_fixed(o['expectedError'], 2)}%)")
    if ok("h-surplus"):
        out.append(f"House surplus {aud(s['surplus'])}/mo at the upper rate")
    if ok("variance"):
        out.append("Declared income supported by payslips")
    if ok("employment"):
        out.append("Employment tenure within documented policy")
    if ok("score"):
        out.append("Credit score within documented cut-offs")
    if truthy(r.get("approval")):
        out.append(f"Policy fit {js_str(r['approval'])}/100 (documented hard checks passed)")
    return out


# Engine result → the shape the existing <LenderCard> expects.
def to_card(r: dict, is_best: bool, loan: dict) -> dict:
    L, s, o, m = r["lender"], r["svc"], r["offer"], r["metrix"]  # noqa: N806
    st = strengths(r)
    if truthy(s.get("business")):
        if s.get("mode") == "dscr":
            capacity_note = (f"Business serviceability at {_fixed_opt(s.get('assessmentRate'), 2)}% (predicted {to_fixed(o['rate'], 2)}% + "
                             f"{prop_str(s, 'bufferPct')}% buffer) on {aud(o['principal'])} financed: EBITDA {aud(s['ebitda'])} p.a. covers "
                             f"business debt service {_fixed_opt(s.get('dscr'), 2)}× (house minimum {to_fixed(s['thresholds']['minDscr'], 2)}×). "
                             f"{js_str(L['name'])} runs its own assessment.")
        else:
            capacity_note = f"{js_str(s['docPath']['label'])} path: {_join(s['docPath']['evidence'], ', ').lower()}; the lender confirms capacity."
    elif gt(s.get("grossAnnual"), 0):
        capacity_note = (f"Serviceability tested at {_fixed_opt(s.get('assessmentRate'), 2)}% (predicted {to_fixed(o['rate'], 2)}% + "
                         f"{prop_str(s, 'bufferPct')}% buffer) on {aud(o['principal'])} financed: surplus {aud(s['surplus'])}/mo, "
                         f"NSR {_fixed_opt(s.get('nsr'), 2)}, DSR {_fixed_opt(s.get('dsr'), 1)}%. {js_str(L['name'])} runs its own calculator.")
    else:
        capacity_note = "Income not yet entered — serviceability pending."
    conduct_note = (f"Rate call: {prop_str(r['prediction'], 'explain')}. Confidence {js_str(o['confidence']['label'])} "
                    f"(expected error ±{to_fixed(o['expectedError'], 2)}%).")
    fail_n = r["counts"]["fail"]
    unresolved = m.get("unresolved")
    n_cond = len(r["conditions"])
    stability_note = (f"{f'{js_str(fail_n)} failed' if truthy(fail_n) else 'No failed'} documented rules · {prop_str(m, 'unresolved')} "
                      f"item{'' if unresolved == 1 and not isinstance(unresolved, bool) else 's'} for the lender to confirm · "
                      f"{n_cond} data gap{_s(n_cond)}. {prop_str(m, 'scope')}")
    top = js_sorted([c for c in r["prediction"]["contributions"] if "points" in c and c["pct"] > 0.05],
                    lambda a, b: b["pct"] - a["pct"])[:2]
    if top:
        drivers = " and ".join(f"{c['label'].lower()} (+{to_fixed(c['pct'], 2)}%)" for c in top)
        drivers_txt = f"The biggest rate drivers are {drivers}."
    else:
        drivers_txt = "Your profile prices at the bottom of their range."
    anika_message = (f"{'Top of the shortlist. ' if is_best else ''}I expect {js_str(L['displayName'])} to price this {aud(loan['amount'])} "
                     f"{'business ' if truthy(loan.get('isBusiness')) else ''}loan at {o['rateLabel']} (their published range is "
                     f"{o['bandLabel']}). {drivers_txt} Repayment about {aud(o['monthly'])}/month including account fees. "
                     f"The lender confirms the final rate after assessment.")
    est_fee = o.get("estFee")
    monthly_fee = o.get("monthlyFee")
    return {
        "id": L["id"], "name": L["name"], "displayName": L["displayName"], "abbr": L["abbr"], "logo": L["logo"], "logoBg": L["logoBg"],
        "rate": o["rateLabel"], "comp": o["compLabel"], "best": is_best, "rateConfidence": o["confidence"]["id"],
        "etFee": nullish(o.get("etFee"), "See lender"),
        "estFee": "Quote" if est_fee is None else f"{aud(est_fee)} once" if truthy(est_fee) else "$0",
        "brokFee": aud(o["brokerage"]),
        "brokerageNote": f"capped at {js_str(L['name'])}'s maximum" if truthy(o.get("brokerageCap")) else "financed into the loan",
        "rateFlex": o["flex"], "predictedRate": o["predictedRate"],
        "baseRepay": aud(o["monthly"]),
        "monthlyFee": "Quote" if monthly_fee is None else aud(monthly_fee) if truthy(monthly_fee) else "$0",
        "totalRepay": aud(o["monthly"]), "totalRepayNum": js_round(o["monthly"]),
        "types": L["types"], "approval": r.get("approval"), "approvalMode": "fit", "likelihood": r.get("likelihood"),
        "reasons": st[:3], "sla": L["sla"],
        "loanTerm": f"{js_str(o['term'])} months", "extraRepayments": L["extraRepayments"],
        "capacityNote": capacity_note, "conductNote": conduct_note, "stabilityNote": stability_note, "anikaMessage": anika_message,
        "decision": r["decision"],
        "weekly": o["monthly"] * 12 / 52, "totalCost": o["totalCost"], "principal": o["principal"], "term": o["term"],
        "balloon": js_or(o.get("balloon"), 0),
        "estFeeNum": est_fee, "monthlyFeeNum": monthly_fee, "brokerageNum": o["brokerage"], "rateNum": o["rate"], "compNum": o["comp"],
        "product": L["product"],
    }


_DECISION_LABEL = {"refer": "WITHIN POLICY — REVIEW", "decline": "OUTSIDE POLICY", "incomplete": "AWAITING INCOME",
                   "quote": "QUOTE REQUIRED"}
_VARIANCE_RE = re.compile(r"Declared vs verified", re.IGNORECASE)
_SVC_RE = re.compile(r"surplus|ratio", re.IGNORECASE)
_TIER = {"high": 0, "medium": 0, "low": 1, "unlikely": 2}


def run_assessment(state: dict, now: datetime | None = None) -> dict:
    if now is None:
        now = datetime.now()
    t0 = time.perf_counter()
    log: list[dict] = []

    def step(stage: str, msg: str, level: str = "info") -> None:
        log.append({"ms": js_round((time.perf_counter() - t0) * 1000), "stage": stage, "msg": msg, "level": level})

    # 1 ─ Profile
    profile = build_applicant_profile(state, now)
    loan = profile["loan"]
    n_liab = len(profile["liabilities"])
    term_txt = js_str(loan["termMonths"]) if loan.get("termMonths") is not None else "— (default 60)"
    step("intake", f"Profile built · {prop_str(loan, 'product')} {aud(loan['amount'])} over {term_txt} months · "
                   f"{len(profile['income']['entries'])} income source(s) · {n_liab} liabilit{'y' if n_liab == 1 else 'ies'}")

    # 2 ─ Income verification
    income = verify_income(profile, now)
    if truthy(loan.get("isBusiness")):
        pass  # commercial: income is the business's — see business steps
    elif income.get("status") == "unverified":
        step("income", f"No payslips extracted — assessing on declared income {aud(income['assessedAnnual'])} p.a.", "warn")
    else:
        ytd = f", YTD run-rate {aud(income['ytdAnnual'])}" if truthy(income.get("ytdAnnual")) else ""
        step("income", f"Anika extracted {prop_str(income, 'count')} payslip(s): {aud(income['payslipAnnual'])} p.a. annualised{ytd}")
        if income.get("variancePct") is not None:
            vp = income["variancePct"]
            step("income", f"Declared {aud(income['declaredWage'])} vs verified {aud(income['verifiedAnnual'])} → variance {to_fixed(vp, 1)}% · "
                           f"using {aud(js_min(income['declaredWage'], income['verifiedAnnual']))}",
                 "error" if abs(vp) > 10 else "warn" if abs(vp) > 5 else "ok")
        for c in income["checks"]:
            if c.get("status") in ("fail", "warn"):
                step("income", f"{prop_str(c, 'label')}: {prop_str(c, 'detail')}", "error" if c["status"] == "fail" else "warn")

    # 3 ─ Real lender matrix + house checks
    biz = build_business_profile(state, now) if truthy(loan.get("isBusiness")) else None
    if biz is not None:
        fin = biz["financials"]
        gst = f"{prop_str(biz, 'gstMonths')} mo" if truthy(biz.get("gstRegistered")) else "no"
        fin_txt = f"EBITDA {aud(fin['ebitda'])} on turnover {aud(fin['turnover'])}" if truthy(fin.get("provided")) else "no financials"
        abn = js_str(biz["abnMonths"]) if biz.get("abnMonths") is not None else "?"
        step("business", f"{js_str(js_or(biz.get('entityName'), 'Business not looked up'))} · {prop_str(biz, 'structure')} · ABN {abn} mo · "
                         f"GST {gst} · {fin_txt}", "info" if truthy(biz.get("lookedUp")) else "warn")
        step("business", f"Directors: {len(biz['directors'])} · guarantors {prop_str(biz, 'guarantors')} · private profiles "
                         f"{prop_str(biz, 'profilesComplete')}/{prop_str(biz, 'profilesRequired')} complete"
                         f"{' · property-backed guarantor' if truthy(biz.get('homeowner')) else ''}",
             "ok" if truthy(biz.get("profilesRequired")) and biz["profilesComplete"] == biz["profilesRequired"] else "warn")
    svc_base = assess_business_serviceability(biz, loan, None) if biz is not None else assess_serviceability(profile, income, HOUSE, None)
    if biz is not None:
        dp = svc_base["docPath"]
        step("business", f"Documentation path: {js_str(dp['label'])} — {prop_str(dp, 'why')}", "info" if dp["id"] == "full" else "ok")
        mode = svc_base["mode"]
        if mode == "dscr":
            msg = (f"DSCR {to_fixed(svc_base['dscr'], 2)}× at reference rate + buffer (house min {js_str(BUSINESS_HOUSE['minDscr'])}×) · "
                   f"existing business debt {aud(biz['existingMonthly'])}/mo")
        elif mode == "lowdoc":
            msg = f"{js_str(dp['label'])} — {_join(dp['evidence'], ', ')}"
        else:
            reasons = svc_base["lowDoc"]["reasons"]
            why_txt = f" ({_join(reasons, '; ')})" if reasons else ""
            msg = f"Full doc — financials needed{why_txt}"
        level = ("warn" if mode == "pending" else
                 "error" if mode == "dscr" and lt(svc_base["dscr"], BUSINESS_HOUSE["minDscr"]) else "ok")
        step("business", msg, level)
    score = (score_business(profile, biz, svc_base, profile["bureau"]["score"]) if biz is not None
             else score_applicant(profile, income, svc_base))
    gid = score["grade"]["id"]
    step("pricing", f"Scorecard {RATE_POLICY_VERSION}: {describe_grade(score)} · predicted Liberty {prop_str(score['lenderGrades'], 'liberty')}, "
                    f"Pepper tier {prop_str(score['lenderGrades'], 'pepper')}",
         "ok" if gid <= "B" else "error" if gid == "E" else "warn")
    pc = state.get("pricingControls")
    controls = {"brokerage": nullish(get(pc, "brokerage"), CONTROLS["brokerage"]["default"]),
                "rateFlex": nullish(get(pc, "rateFlex"), CONTROLS["rateFlex"]["default"])}
    pricing_ctx = {"score": score, "quoteLog": js_or(state.get("quoteLog"), []), "controls": controls, "now": now}
    locked = " (locked)" if truthy(get(pc, "brokerageLocked")) or truthy(get(pc, "rateFlexLocked")) else ""
    step("pricing", f"Manager controls: brokerage {aud(controls['brokerage'])} · rate flex −{to_fixed(controls['rateFlex'], 2)}%{locked}")
    panel = evaluate_panel(profile, income, svc_base, pricing_ctx, biz)
    step("matrix", f"{MATRIX_VERSION} · {len(panel['results'])} lender products screened · tax {TAX_YEAR}")
    if truthy(panel.get("error")):
        step("matrix", f"Matrix input error: {js_str(panel['error'])}", "error")
    for x in panel["assumptions"]:
        step("matrix", f"Assumed {js_str(x['field'])} = {js_str(x['value'])} ({js_str(x['why'])})", "warn")
    results = panel["results"]
    for r in results:
        r["likelihood"] = estimate_approval(r, score, income)
    for r in results:
        lname = r["lender"]["displayName"]
        extra = f" · {prop_str(r['prediction'], 'explain')} · surplus {aud(r['svc']['surplus'])}" if r["offer"] else ""
        step("matrix", f"{js_str(lname)} · {js_str(r['lender']['product'])}: {js_str(_DECISION_LABEL.get(r['decision']))} · "
                       f"fit {js_str(r['approval'])}/100" + extra,
             "error" if r["decision"] == "decline" else "ok" if r["decision"] == "refer" else "warn")
        for f in r["failReasons"]:
            step("matrix", f"  ✕ {js_str(lname)} — {f}", "error")

    # 4 ─ Recommendation (Lender Metrix weighted ranking order)
    # Rank on PREDICTED pricing: fit 25 · approval likelihood 20 · cost 20 · rate 15 · fees 10 · documents 10, low-confidence −5
    eligible = [r for r in results if is_eligible(r)]
    min_cost = js_min([r["offer"]["totalCost"] for r in eligible] + [INF])
    min_rate = js_min([r["offer"]["rate"] for r in eligible] + [INF])
    for r in eligible:
        c = nullish(get(r, "metrix", "ranking", "components"), {})
        rank = {"fit": r["approval"], "cost": div(min_cost, r["offer"]["totalCost"]) * 100,
                "rate": div(min_rate, r["offer"]["rate"]) * 100,
                "fees": nullish(c.get("fees"), 0), "documents": nullish(c.get("documents"), 0)}
        rank["likelihood"] = nullish(get(r, "likelihood", "pct"), 0)
        r["rank"] = rank
        # fit 25 · approval likelihood 20 · lifetime cost 20 · rate 15 · fees 10 · documents 10
        r["score"] = (rank["fit"] * 0.25 + rank["likelihood"] * 0.20 + rank["cost"] * 0.20 + rank["rate"] * 0.15
                      + rank["fees"] * 0.10 + rank["documents"] * 0.10
                      - (OFFER["rankingPenalty"]["lowConfidence"] if r["offer"]["confidence"]["id"] == "low" else 0)
                      - (OFFER["rankingPenalty"]["proxyGrade"] if truthy(get(r, "prediction", "proxy")) else 0))

    # Lenders where approval looks unlikely as entered never lead the shortlist
    def tier(r: dict) -> int:
        b = get(r, "likelihood", "band")
        return nullish(_TIER.get(b) if isinstance(b, str) else None, 1)

    def by_tier_score(a: dict, b: dict) -> Any:
        t = tier(a) - tier(b)
        return t if truthy(t) else b["score"] - a["score"]

    eligible = js_sorted(eligible, by_tier_score)
    quote_required = [r for r in results if r["decision"] == "quote"]
    incomplete = [r for r in results if r["decision"] == "incomplete"]
    declined = [r for r in results if r["decision"] == "decline"]
    best = eligible[0] if eligible else None

    if loan.get("product") == "novated":
        recommendation = {
            "status": "quote",
            "headline": "Novated lease quote review",
            "why": [],
            "conditions": [],
            "suggestion": "A lease specialist needs to confirm employer participation and arrange a provider quote.",
        }
    elif truthy(panel.get("noPolicy")):
        svc_ok = svc_base.get("mode") == "dscr" and ge(svc_base.get("dscr"), BUSINESS_HOUSE["minDscr"])
        purpose_label = loan.get("purposeLabel")
        recommendation = {
            "status": "quote",
            "headline": (f"Unsecured business loan · {aud(loan['amount'])} for "
                         f"{'undefined' if purpose_label is None else js_str(purpose_label).lower()} — quote-based lenders"),
            "why": [
                f"No unsecured commercial policy is loaded in {MATRIX_VERSION.split(' ·')[0]} — lenders price these on a quote",
                (f"Business cover {to_fixed(svc_base['dscr'], 2)}× at the reference rate + buffer (house minimum {js_str(BUSINESS_HOUSE['minDscr'])}×)"
                 if svc_base.get("mode") == "dscr" else "Business financials or 6 months of bank statements needed to size the facility"),
                f"Pricing grade {js_str(score['grade']['id'])} ({js_str(score['grade']['label'])}) from the commercial scorecard",
            ],
            "conditions": [
                *([f"{js_str(biz['profilesRequired'] - biz['profilesComplete'])} director profile(s) outstanding"]
                  if biz["profilesComplete"] < biz["profilesRequired"] else []),
                *(["ATO debt with no payment plan"] if gt(biz["financials"].get("atoDebt"), 0) and not truthy(biz["financials"].get("atoPlan")) else []),
                "6 months business bank statements (open banking) for the lender's cash-flow assessment",
            ],
            "suggestion": ("Send the application to quote with unsecured business lenders (cash-flow lenders assess bank statements and BAS)."
                           if svc_ok or svc_base.get("mode") != "dscr"
                           else f"Cover is {to_fixed(svc_base['dscr'], 2)}× — reduce the amount to about {aud(svc_base['maxLoan'])} or extend the term before requesting quotes."),
            "quoteRequired": [],
        }
        step("recommend", recommendation["headline"], "warn")
    elif best is not None:
        alt = eligible[1] if len(eligible) > 1 else None
        why = strengths(best)
        why.insert(0, f"Highest weighted score {to_fixed(best['score'], 1)}/100 (fit 25%, approval likelihood 20%, predicted cost 20%, "
                      f"predicted rate 15%, fees 10%, documents 10%)")
        joint = profile["applicant"].get("joint")
        bo = best["offer"]
        recommendation = {
            "status": "conditional",
            "lenderId": best["lender"]["id"],
            "headline": (f"{js_str(best['lender']['displayName'])} — {js_str(best['lender']['product'])}: predicted {bo['rateLabel']} "
                         f"(comparison {bo['compLabel']}) · {aud(bo['monthly'])}/month over {js_str(bo['term'])} months"),
            "why": why,
            "conditions": unique([
                *best["conditions"], *best["referReasons"],
                *([f"Joint applicant {js_str(js_or(joint.get('name'), ''))} still to complete their private profile — assessed on the main applicant's income until then"]
                  if truthy(joint) and joint.get("status") != "completed" else []),
                *(["Partner's 2 most recent payslips to verify the income used to share living costs"] if truthy(profile["expenses"].get("partner")) else []),
                f"{prop_str(best['metrix'], 'unresolved')} lender confirmation item(s) — see matrix",
            ]),
            "savingVsNext": alt["offer"]["totalCost"] - bo["totalCost"] if alt is not None else None,
            "nextBest": alt["lender"]["displayName"] if alt is not None else None,
            "quoteRequired": [r["lender"]["displayName"] for r in quote_required],
        }
        ahead = f" ahead of {js_str(alt['lender']['displayName'])} ({_fixed_opt(alt.get('score'), 1)})" if alt is not None else ""
        step("recommend", f"Shortlist leader {js_str(best['lender']['displayName'])} (score {_fixed_opt(best.get('score'), 1)}){ahead}", "ok")
    elif incomplete:
        n = len(incomplete)
        recommendation = {
            "status": "incomplete",
            "headline": f"Waiting for income — {n} lender product{'s' if n > 1 else ''} pass documented rules so far",
            "why": [], "conditions": unique(c for r in incomplete for c in r["conditions"]),
            "suggestion": "Serviceability runs as soon as income amounts are entered on the Income screen.",
        }
        step("recommend", recommendation["headline"], "warn")
    else:
        variance_only = [r for r in results if r["failReasons"] and all(_VARIANCE_RE.search(f) for f in r["failReasons"])]
        scenarios = [] if truthy(panel.get("noPolicy")) else what_if(profile, income, svc_base, results, pricing_ctx, biz,
                                                                     profile["bureau"]["score"])
        best_fix = next((x for x in scenarios if x["count"] > 0), None)
        closest_list = js_sorted([r for r in results if r["offer"] and r["failReasons"] and all(_SVC_RE.search(f) for f in r["failReasons"])],
                                 lambda a, b: b["svc"]["surplus"] - a["svc"]["surplus"])
        closest = closest_list[0] if closest_list else None
        if variance_only:
            suggestion = (f"Declared income is {to_fixed(income['variancePct'], 0)}% above what the payslips support "
                          f"({aud(income['declaredWage'])} vs {aud(income['verifiedAnnual'])}). Confirm income with the customer — on the verified "
                          f"figure {len(variance_only)} lender product(s) ({_join([r['lender']['displayName'] for r in variance_only], ', ')}) "
                          f"pass every other rule.")
        elif best_fix is not None:
            bc = best_fix["count"]
            suggestion = (f"{best_fix['label']} → {bc} lender product{'s' if bc > 1 else ''} fit ({_join(best_fix['lenders'], ', ')}). "
                          f"{best_fix['detail']}.")
        elif closest is not None:
            cs = closest["svc"]
            suggestion = (f"Not serviceable: with {js_str(closest['lender']['displayName'])} (closest), net income {aud(cs['netMonthly'])}/mo vs "
                          f"outgoings {aud(cs['totalOutgoings'])}/mo — {aud(cs['thresholds']['minSurplus'] - cs['surplus'])}/mo short of the "
                          f"house minimum surplus.")
        elif quote_required:
            suggestion = (f"Request quotes from {_join([r['lender']['displayName'] for r in quote_required], ', ')} — they pass documented "
                          f"rules but have no published pricing for this scenario.")
        else:
            suggestion = "Review the failed rules in the lender matrix — each is cited to the lender document."
        recommendation = {
            "status": "no_match",
            "headline": (f"No priced lender fits — {len(quote_required)} need a quote" if quote_required
                         else "No lender fits this application as entered"),
            "why": [], "conditions": [], "scenarios": scenarios,
            "quoteRequired": [r["lender"]["displayName"] for r in quote_required],
            "suggestion": suggestion,
        }
        step("recommend", f"No shortlisted lender. {suggestion}", "error")
        for x in scenarios:
            fit_list = f" — {_join(x['lenders'], ', ')}" if x["count"] else ""
            step("what-if", f"{x['label']}: {x['count']} product(s) fit{fit_list}", "ok" if x["count"] else "info")

    cards = [to_card(r, r is best, loan) for r in eligible]

    # Anika Live: potential lenders while the customer is still filling in the form
    def by_pending(x: dict, y: dict) -> Any:
        d = y["likelihood"]["pct"] - x["likelihood"]["pct"]
        return d if truthy(d) else x["offer"]["rate"] - y["offer"]["rate"]

    pending = js_sorted([r for r in results if r["offer"] and r["decision"] == "incomplete"], by_pending)

    def completeness() -> float:
        flow = "business" if state.get("loanUse") == "business" else "consumer"
        summary_idx = screen_index("summary")
        steps = [x for x in flow_screens(flow, state) if x["index"] < summary_idx]
        completed = js_or(state.get("completedScreens"), [])
        done = len([x for x in steps if includes(completed, x["index"])])
        return js_round((score["completeness"] * 0.5 + (done / len(steps) if steps else 0) * 0.5) * 100) / 100

    live = {
        "lenders": [{
            "id": r["lender"]["id"], "name": r["lender"]["name"], "displayName": r["lender"]["displayName"], "product": r["lender"]["product"],
            "abbr": r["lender"]["abbr"], "logo": r["lender"]["logo"], "logoBg": r["lender"]["logoBg"],
            "rate": r["offer"]["rate"], "band": r["offer"]["bandLabel"], "monthly": r["offer"]["monthly"], "term": r["offer"]["term"],
            "confidence": r["offer"]["confidence"], "likelihood": r["likelihood"], "fit": r["approval"], "decision": r["decision"],
            "comp": r["offer"]["comp"], "compBasis": r["offer"]["compBasis"], "brokerage": r["offer"]["brokerage"],
            "exitFee": r["offer"].get("etFee"), "estFee": r["offer"]["estFee"], "monthlyFee": r["offer"]["monthlyFee"], "principal": r["offer"]["principal"],
            "balloon": js_or(r["offer"].get("balloon"), 0), "totalCost": r["offer"]["totalCost"],
        } for r in [*eligible, *pending]],
        "quoteOnly": [r["lender"]["displayName"] for r in results if r["decision"] == "quote"],
        "outside": len(declined),
        # Half scorecard data quality, half how much of the application is filled in
        "completeness": completeness(),
        "estimateVersion": APPROVAL_ESTIMATE["version"],
    }
    if best is not None:
        best_svc = best["svc"]
    else:
        first = next((r for r in results if r["offer"]), None)
        best_svc = first["svc"] if first is not None else svc_base

    status = recommendation["status"]
    if status in ("incomplete", "quote"):
        head_status = "grey"
    elif best is None:
        head_status = "red"
    elif gt(best_svc.get("surplus"), best_svc["thresholds"]["minSurplus"] * 3):
        head_status = "green"
    else:
        head_status = "amber"

    return {
        "ranAt": to_iso(now),
        "policyVersion": POLICY_VERSION,
        "profile": profile,
        "ledger": build_inputs_ledger(profile, income, panel["assumptions"], biz),
        "income": income,
        "business": {"profile": biz, "svc": svc_base} if biz is not None else None,
        "noPolicy": truthy(panel.get("noPolicy")),
        "scenario": panel["scenario"],
        "assumptions": panel["assumptions"],
        "pricing": score,
        "controls": controls,
        "results": results, "eligible": eligible, "quoteRequired": quote_required, "declined": declined, "best": best,
        "recommendation": recommendation,
        "cards": cards,
        "live": live,
        "headline": {
            "grossMonthly": best_svc.get("grossMonthly"),
            "netMonthly": best_svc.get("netMonthly"),
            "surplus": best_svc.get("surplus"),
            "dsr": best_svc.get("dsr"),
            "debtRepayments": best_svc["commitmentsMonthly"] + best_svc["newRepayActual"],
            "matches": len(eligible),
            "panel": len(results),
            "status": head_status,
        },
        "log": log,
    }
