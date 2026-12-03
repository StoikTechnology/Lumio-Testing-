"""The customer view of an assessment (app/services/customer_view.py) over every frozen journey
fixture: it must validate against the published schema without losing a field, and never carry
internal policy detail or other people's data."""

import copy
import gzip
import json
import re
from datetime import datetime
from pathlib import Path

import pytest

from app.api.schemas.estimate import CustomerAssessment, CustomerLenderCard, CustomerLiveLender, CustomerLiveSummary
from app.engine.assess import run_assessment
from app.engine.serialize import to_jsonable
from app.services.customer_view import ESTIMATE_RATE, customer_view, repayment_estimate
from tests.customer_safety import DASH, assert_customer_safe, copy_problems, leaks

FIX = sorted((Path(__file__).resolve().parents[4] / "contracts/fixtures/engine/journey").glob("*.json.gz"))
INTERNAL = {"results", "eligible", "declined", "quoteRequired", "best", "pricing", "ledger", "scenario", "assumptions", "log"}


def load(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


@pytest.mark.parametrize("path", FIX, ids=[p.name.removesuffix(".json.gz") for p in FIX])
def test_customer_view_matches_schema_and_hides_internals(path):
    case = load(path)
    a, state = case["expect"]["assessment"], case["state"]
    view = customer_view(a, state)
    # Every key survives the response model (response models drop undeclared keys).
    assert CustomerAssessment.model_validate(view).model_dump(exclude_unset=True) == view
    assert not INTERNAL & set(view)
    assert not {"bureau", "bank", "documents", "address", "addressParts"} & set(view["profile"])
    text = json.dumps(view)
    assert '"thresholds"' not in text and '"contributions"' not in text and '"rules"' not in text
    if view["business"]:
        assert all(set(d) <= {"id", "name", "role", "shareholding", "guarantor", "isApplicant", "status", "progress"}
                   for d in view["business"]["profile"]["directors"])  # fmt: skip
    if view["recommendation"]["status"] not in ("quote", "incomplete"):
        assert view["recommendation"]["conditions"] == [], "lender refer reasons stay with the credit team"


def test_repayment_estimate_from_the_top_priced_lender():
    """The disclosure uses the cheapest priced lender for the customer's term (its starting rate and fees)."""
    case = load(next(p for p in FIX if p.name == "low-score.json.gz"))
    a, state = case["expect"]["assessment"], case["state"]
    view = customer_view(a, state)
    r = repayment_estimate(state, a)
    priced = [x for x in view["live"]["lenders"] if x.get("decision") == "refer" and x["term"] == r["termMonths"]]
    assert priced, "the fixture has priced lenders"
    best = min(priced, key=lambda x: (x["rate"], x["monthly"]))
    assert r["predicted"] and r["lender"] == best["displayName"] and r["rate"] == best["rate"]
    assert r["repayments"]["monthly"] == best["monthly"]
    assert r["repayments"]["weekly"] == best["monthly"] * 12 / 52


def test_repayment_estimate_without_a_price_is_illustrative():
    """No lender priced for this term yet: an illustrative rate, never presented as a lender's offer."""
    a = {"live": {"lenders": [{"id": "wisr", "displayName": "Wisr", "decision": "refer", "term": 60, "rate": 9.9}]}, "noPolicy": False}
    r = repayment_estimate({"loanType": "personal", "loanAmount": 25000, "loanTerm": 60}, a)
    assert not r["predicted"] and r["lender"] is None and r["rate"] == ESTIMATE_RATE


def test_repayment_estimate_illustrative_asset_rate_on_amount_after_deposit():
    r = repayment_estimate(
        {"loanType": "car", "vehicleCondition": "used", "loanAmount": 40000, "deposit": 5000, "loanTerm": 60,
         "pricingControls": {"brokerage": 990}},
        {"live": {"lenders": []}},
    )  # fmt: skip
    assert not r["predicted"] and r["rate"] == ESTIMATE_RATE and r["amount"] == 35000 and r["secured"]
    assert r["compBench"] == {"amount": 30000, "months": 60}
    assert r["comp"] > ESTIMATE_RATE
    # level monthly repayment on $35,990 (brokerage financed) over 60 months
    assert round(r["repayments"]["monthly"]) == 695


def test_repayment_estimate_business_unsecured_is_illustrative_until_quoted():
    r = repayment_estimate({"loanType": "bizunsecured", "loanAmount": 80000, "loanTerm": 36}, {"live": {"lenders": []}, "noPolicy": True})
    assert r["business"] and not r["predicted"] and r["rate"] == ESTIMATE_RATE and r["lender"] is None


# ── no internal credit policy, ever (tests/customer_safety.py) ──────────────────────────────
@pytest.mark.parametrize("path", FIX, ids=[p.name.removesuffix(".json.gz") for p in FIX])
def test_customer_view_never_leaks_internal_policy(path):
    case = load(path)
    view = customer_view(case["expect"]["assessment"], case["state"])
    assert_customer_safe(view, path.name)
    # the response model is just as strict: nothing undeclared survives serialisation
    assert_customer_safe(CustomerAssessment.model_validate(view).model_dump(mode="json"), path.name)


def test_leak_scanner_bites():
    """The scanner catches each class of leak the review found (guards against a scanner that passes everything)."""
    samples = [
        {"likelihood": {"label": "Low", "basis": "Policy fit 40/100 · grade D"}},
        {"note": "Rate call: Band 5.95–26.95% · risk 57/100 → 80% into band → 22.68%"},
        {"msg": "The biggest rate drivers are credit score (equifax) (+9.48%)"},
        {"controls": {"brokerage": 990}},
        {"rateFlex": 0},
        {"upgrade": "No property-backed director — needs credit score ≥ 700"},
    ]
    for s in samples:
        assert leaks(s), s
    assert not leaks({"rate": "22.68%", "weekly": 168, "brokFee": "$990", "likelihood": {"band": "low", "label": "Possible"}})


def _with_codirector_homeowner(state: dict, homeowner: bool) -> dict:
    s = copy.deepcopy(state)
    for d in s["directors"]:
        if not d.get("isApplicant"):
            d.setdefault("invite", {}).setdefault("summary", {})["homeowner"] = homeowner
    return s


@pytest.mark.parametrize("homeowner", [False, True])
def test_codirector_home_ownership_never_reaches_the_customer(homeowner):
    case = load(next(p for p in FIX if p.name == "biz-van.json.gz"))
    state = _with_codirector_homeowner(case["state"], homeowner)
    now = datetime.fromisoformat(case["now"])
    a = to_jsonable(run_assessment(copy.deepcopy(state), now))
    assert a["business"]["profile"]["homeowner"] is homeowner, "the staff assessment still uses it"
    view = customer_view(a, state)
    assert "homeowner" not in view["business"]["profile"]
    assert_customer_safe(view)
    dp = view["business"]["svc"]["docPath"]
    assert "director" not in f"{dp['why']} {dp['upgrade']}".lower()


def test_cards_and_live_lenders_are_allow_listed():
    case = load(next(p for p in FIX if p.name == "low-score.json.gz"))
    view = customer_view(case["expect"]["assessment"], case["state"])
    card, live = view["cards"][0], view["live"]["lenders"][0]
    assert set(card) == set(CustomerLenderCard.model_fields)
    assert set(live) == set(CustomerLiveLender.model_fields)
    assert set(view["live"]) == set(CustomerLiveSummary.model_fields)
    assert "controls" not in view
    # what the customer needs to choose a lender is all still there
    assert card["displayName"] and card["rate"].endswith("%") and card["comp"].endswith("%") and card["weekly"] > 0
    assert card["brokFee"] == "$990" and card["brokerageNum"] == 990, "brokerage is disclosed to customers"
    assert card["totalCost"] > card["principal"] and card["term"] == 60
    assert card["likelihood"] == {"band": "low", "label": "Possible"} and card["fitLabel"]
    assert card["documents"] and card["anikaMessage"].startswith("This illustration uses the lender")
    assert card["best"] and card["rateNum"] <= min(c["rateNum"] for c in view["cards"])


# ── customer copy house style (docs/CONTENT_STYLE.md) ───────────────────────────────────────
# tests/customer_safety.copy_problems (the content lint's dash rule, plus "Unified Loans", "e.g." and
# arrows), applied to every string the API sends to the customer's browser.
# Not copy, so exempt from the rule (matched against the JSON path, list indices written as []):
#  * machine values the browser never shows as text: ids, codes, enum values, status/band codes,
#    timestamps, the policy version identifier, logo paths and CSS backgrounds;
#  * proper names: lender names and abbreviations (spelled by the lender);
#  * the customer's own data as they entered it (or as it appears on their documents): names,
#    employer, role, business names and industry. We show it back exactly as given.
EXEMPT_PATHS = re.compile(
    r"^\$\.(ranAt|policyVersion|engine)$"
    r"|\.(id|status|kind|mode|logo|logoBg|abbr|displayName|type|frequency|types\[\])$"
    r"|^\$\.cards\[\]\.likelihood\.band$|^\$\.live\.lenders\[\]\.likelihood\.band$"
    r"|^\$\.profile\.loan\.(product|purpose|equipmentClass)$"
    r"|^\$\.profile\.applicant\.(name|firstName|lastName|joint\.name|residency|relationship|livingStatus)$"
    r"|^\$\.profile\.employment\.(employer|role|primaryType)$"
    r"|^\$\.profile\.expenses\.shareBasis$|^\$\.profile\.liabilities\[\]\.lender$"
    r"|^\$\.business\.profile\.(abn|abnStatus|structure|entityName|tradingName|industry|financialYearEnd)$"
    r"|^\$\.business\.profile\.directors\[\]\.(name|role)$"
    r"|^\$\.live\.quoteOnly\[\]$|^\$\.repayment\.lender$"
)


def _copy_strings(v, path="$"):
    if isinstance(v, str):
        if not EXEMPT_PATHS.search(path):
            yield path, v
    elif isinstance(v, dict):
        for k, x in v.items():
            yield from _copy_strings(x, f"{path}.{k}")
    elif isinstance(v, list):
        for x in v:
            yield from _copy_strings(x, f"{path}[]")


def _own_data(a: dict, view: dict) -> list[str]:
    """Customer data that copy may quote back (employer and name from their payslip or answers)."""
    fields = ((a.get("income") or {}).get("latest") or {}).get("fields") or {}
    vals = [fields.get("employer"), fields.get("employeeName"), fields.get("employmentBasis"),
            view["profile"]["employment"].get("employer"), view["profile"]["applicant"].get("name")]  # fmt: skip
    return sorted((x for x in vals if isinstance(x, str) and x), key=len, reverse=True)


@pytest.mark.parametrize("path", FIX, ids=[p.name.removesuffix(".json.gz") for p in FIX])
def test_customer_copy_follows_the_house_style(path):
    case = load(path)
    a = case["expect"]["assessment"]
    view = customer_view(a, case["state"])
    own = _own_data(a, view)
    bad = [f"{where}: {text} ({', '.join(why)})" for where, text in _copy_strings(view) if (why := copy_problems(text, own))]
    assert not bad, "customer copy breaks the house style:\n  " + "\n  ".join(bad)


def test_dash_rule_bites():
    for s in ["A — B", "1–7 years", "low-doc", "a - b", "−$50"]:
        assert DASH.search(s), s
    for s in ["Unified Loans", "e.g. a car", "BAS etc.", "Income → expenses", "Car · Van"]:
        assert copy_problems(s), s
    assert not copy_problems("Your Mercedes-Benz loan with ACME-Co", own=["ACME-Co"])
    for s in ["$450 to $1,990", "Mercedes", "full time", "ID 12"]:
        assert not DASH.search(s), s
