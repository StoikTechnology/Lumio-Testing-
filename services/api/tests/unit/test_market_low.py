"""Today's lowest rate on our panel (app/services/market_rates.py), the per-estimate comparison with it,
repayments as dollar figures (weekly and monthly, the term as its own item) and the what-if changes
offered when no lender fits. Everything here is customer view: it must stay customer safe."""

import copy
import gzip
import json
from datetime import datetime
from pathlib import Path

import pytest

from app.api.schemas.estimate import CustomerAssessment
from app.engine.assess import run_assessment
from app.engine.lender_metrix.engine import LM
from app.engine.serialize import to_jsonable
from app.services import customer_copy, market_rates
from app.services.customer_view import customer_view
from tests.customer_safety import assert_customer_safe, copy_problems

FIX = sorted((Path(__file__).resolve().parents[4] / "contracts/fixtures/engine/journey").glob("*.json.gz"))
IDS = [p.name.removesuffix(".json.gz") for p in FIX]


def load(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def fixture(name: str) -> dict:
    return load(next(p for p in FIX if p.name == f"{name}.json.gz"))


def view_for(name: str, **changes) -> tuple[dict, dict]:
    case = fixture(name)
    state = {**copy.deepcopy(case["state"]), **changes}
    a = to_jsonable(run_assessment(state, datetime(2026, 10, 19)))
    return a, customer_view(a, state)


# ── the lowest published rate ───────────────────────────────────────────────
@pytest.mark.parametrize("product", ["personal", "securedPersonal", "car", "caravan", "motorbike", "commercial", "equipment"])
def test_published_floor_is_the_lowest_floor_the_matrix_publishes(product):
    found = market_rates.published_floor(product)
    assert found is not None and found["rate"] > 0 and isinstance(found["lenderName"], str)
    # No published band for the product (the same benchmark scenario) starts lower.
    options = LM.match(copy.deepcopy({**market_rates.DEFAULTS, **market_rates._STRONGEST, "product": product}))
    floors = [o["rate"][0] for o in options if o.get("rate")]
    assert found["rate"] == round(min(floors), 2)
    assert any(o["lender"] == found["lenderName"] and o["rate"] and round(o["rate"][0], 2) == found["rate"] for o in options)


def test_published_floor_is_cached_and_copied():
    a = market_rates.published_floor("car")
    a["rate"] = 0
    assert market_rates.published_floor("car")["rate"] > 0
    assert market_rates.published_floor(None) is None and market_rates.published_floor("") is None


@pytest.mark.parametrize("path", FIX, ids=IDS)
def test_estimates_are_starting_rate_illustrations_not_compared_with_the_market(path):
    """Since the journey shows each lender's starting rate as an illustration, estimates are no longer
    compared with "today's lowest rate" (that comparison implied a personal quote)."""
    case = load(path)
    a = case["expect"]["assessment"]
    view = customer_view(a, case["state"])
    assert CustomerAssessment.model_validate(view).model_dump(exclude_unset=True) == view
    assert_customer_safe(view, path.name)
    assert view["marketLow"] is None
    rows = list(view["cards"] or []) + list((view["live"] or {}).get("lenders", []))
    for row in rows:
        assert row["aboveLowest"] is None and row["lowestNote"] is None
    assert view["repayment"]["aboveLowest"] is None and view["repayment"]["lowestNote"] is None


def test_lowest_note_wording():
    low = {"rate": 6.99}
    assert customer_copy.lowest_note(0.66, low) == "0.66% p.a. above today's lowest rate of 6.99% p.a."
    assert customer_copy.lowest_note(0, low) == "This is today's lowest rate"
    assert customer_copy.lowest_note(None, low) is None and customer_copy.lowest_note(1, None) is None
    assert market_rates.above_lowest(6.5, {"rate": 6.99}) == 0, "never negative"
    assert market_rates.above_lowest(7.654, {"rate": 6.99}) == 0.66
    assert market_rates.above_lowest(None, {"rate": 6.99}) is None and market_rates.above_lowest(True, {"rate": 6.99}) is None
    for text in (customer_copy.MARKET_LOW_WHY, customer_copy.market_low_summary({"rate": 5.95, "asOf": "2026-09-30", "lenderName": "Wisr"})):
        assert not copy_problems(text), text


# ── repayments as dollar figures, the term as its own item ─────────────────
def test_term_label_and_words():
    assert customer_copy.term_label(60) == "5 years (60 months)"
    assert customer_copy.term_label(12) == "1 year (12 months)"
    assert customer_copy.term_label(18) == "18 months"
    assert customer_copy.term_label(None) is None and customer_copy.term_label(0) is None
    assert customer_copy.term_words(84) == "7 years" and customer_copy.term_words(30) == "30 months"
    assert customer_copy.date_label("2026-09-30") == "30 September 2026" and customer_copy.date_label("nope") is None


def test_weekly_and_monthly_repayments_come_from_the_api():
    view = customer_view(fixture("caravan")["expect"]["assessment"], fixture("caravan")["state"])
    for x in view["live"]["lenders"]:
        assert x["weekly"] == pytest.approx(x["monthly"] * 12 / 52) and x["termLabel"] == "5 years (60 months)"
    for c in view["cards"]:
        assert c["weekly"] == pytest.approx(c["monthly"] * 12 / 52) and round(c["monthly"]) == c["totalRepayNum"]
        assert c["termLabel"] == "5 years (60 months)"
        assert c["anikaMessage"].startswith("This illustration uses the lender")
    assert view["repayment"]["termLabel"] == "5 years (60 months)"
    assert " a week or $" in view["recommendation"]["headline"] and view["recommendation"]["headline"].endswith("over 5 years")


# ── what could help when no lender fits ─────────────────────────────────────
@pytest.mark.parametrize("path", FIX, ids=IDS)
def test_what_ifs_come_from_the_engine_scenarios(path):
    case = load(path)
    a = case["expect"]["assessment"]
    view = customer_view(a, case["state"])
    rec = view["recommendation"]
    if rec["status"] != "no_match":
        assert rec["whatIfs"] == []
        return
    tested = {s["id"]: s for s in a["recommendation"].get("scenarios") or [] if s.get("count")}
    for w in rec["whatIfs"]:
        assert not copy_problems(w["title"]) and not copy_problems(w["detail"]), w
        if w["id"] == "joint":
            assert w["lenders"] is None and w["patch"]["jointApplicant"] is True and w["screen"] == "profile"
            continue
        sc = tested["amount" if w["id"] == "deposit" else w["id"]]
        assert w["lenders"] == sc["count"] > 0, "only changes the engines found would let a lender fit"


def test_a_longer_term_is_offered_with_the_answer_to_change():
    a, view = view_for("caravan", loanAmount=120000, incomeEntries={"wage": {"amount": "80000", "frequency": "Annually"}})
    assert view["recommendation"]["status"] == "no_match"
    term = next(w for w in view["recommendation"]["whatIfs"] if w["id"] == "term")
    assert term["title"] == "Choose a 7 year term" and term["screen"] == "loandetails" and term["lenders"] >= 1
    assert term["patch"] == {"loanAmount": None, "deposit": None, "loanTerm": 84, "jointApplicant": None}
    assert "could then fit" in term["detail"] and "approv" not in term["detail"].lower(), "never a promise"
    assert_customer_safe(view)
    # The patch, applied, really does let a lender fit (the what-if is the engine's own re-screen).
    _, after = view_for("caravan", loanAmount=120000, loanTerm=84, incomeEntries={"wage": {"amount": "80000", "frequency": "Annually"}})
    assert after["cards"] and after["recommendation"]["whatIfs"] == []


def test_a_smaller_amount_and_a_larger_deposit_change_the_same_financed_amount():
    sc = {"id": "amount", "label": "Reduce loan to $50,000", "count": 2, "lenders": ["Wisr", "Firstmac"]}
    _, base = view_for("caravan", loanAmount=120000, incomeEntries={"wage": {"amount": "80000", "frequency": "Annually"}})
    a, _ = view_for("caravan", loanAmount=120000, incomeEntries={"wage": {"amount": "80000", "frequency": "Annually"}})
    a = copy.deepcopy(a)
    a["recommendation"]["scenarios"] = [sc]
    state = {**fixture("caravan")["state"], "loanAmount": 120000}
    out = {w["id"]: w for w in customer_view(a, state)["recommendation"]["whatIfs"]}
    deposit = state["deposit"]
    assert out["amount"]["patch"]["loanAmount"] == 50000 + deposit, "the price for an asset loan: financed amount plus deposit"
    assert out["deposit"]["patch"]["deposit"] == deposit + (120000 - deposit - 50000)
    assert out["amount"]["title"] == "Borrow about $50,000" and out["deposit"]["title"].startswith("Add $")
    assert "2 loan options could then fit (Wisr and Firstmac)" in out["amount"]["detail"]
    assert base["recommendation"]["status"] == "no_match"
