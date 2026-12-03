"""
Journey engines, stage by stage: the Python engines must reproduce what the
TypeScript engines computed for the same wire-format journey state.

Each stage feeds the TypeScript output of the previous stage as its input,
so a stage can be ported and verified on its own:

    profile    build_applicant_profile(state, now)
    income     verify_income(<ts profile>, now)
    business   build_business_profile(state, now)
    svcBase    assess_serviceability / assess_business_serviceability(<ts inputs>)
    score      score_applicant / score_business(<ts inputs>)
    scenario   to_scenario(<ts inputs>) -> scenario, assumptions
    lm         match(<ts scenario>)
    assessment run_assessment(state, now)            (end to end)
    sections   build_all_sections(state, <ts assessment>, now)
    missing    missing_for(screen, state, <ts assessment>, now)
"""

import copy
import importlib
from datetime import datetime

import pytest

from .compare import assert_same
from .conftest import load


def need(module: str):
    try:
        return importlib.import_module(module)
    except ImportError as e:  # stage not ported yet
        pytest.skip(f"{module} not ported yet ({e})")


def setup(path):
    c = load(path)
    return c, copy.deepcopy(c["state"]), datetime.fromisoformat(c["now"]), c["expect"]


def test_profile(journey_case):
    m = need("app.engine.applicant_profile")
    c, state, now, x = setup(journey_case)
    assert_same(x["profile"], m.build_applicant_profile(state, now), "profile")


def test_income(journey_case):
    m = need("app.engine.income_verification")
    c, state, now, x = setup(journey_case)
    assert_same(x["income"], m.verify_income(copy.deepcopy(x["profile"]), now), "income")


def test_business(journey_case):
    m = need("app.engine.business")
    c, state, now, x = setup(journey_case)
    if x["business"] is None:
        pytest.skip("consumer case")
    assert_same(x["business"], m.build_business_profile(state, now), "business")


def test_svc_base(journey_case):
    c, state, now, x = setup(journey_case)
    p = copy.deepcopy(x["profile"])
    if x["business"] is not None:
        m = need("app.engine.business")
        got = m.assess_business_serviceability(copy.deepcopy(x["business"]), p["loan"], None)
    else:
        m = need("app.engine.serviceability")
        house = need("app.engine.lender_metrix.adapter").HOUSE
        got = m.assess_serviceability(p, copy.deepcopy(x["income"]), house, None)
    assert_same(x["svcBase"], got, "svcBase")


def test_score(journey_case):
    c, state, now, x = setup(journey_case)
    p = copy.deepcopy(x["profile"])
    if x["business"] is not None:
        m = need("app.engine.business")
        got = m.score_business(p, copy.deepcopy(x["business"]), copy.deepcopy(x["svcBase"]), p["bureau"]["score"])
    else:
        m = need("app.engine.pricing.rate_predictor")
        got = m.score_applicant(p, copy.deepcopy(x["income"]), copy.deepcopy(x["svcBase"]))
    assert_same(x["score"], got, "score")


def test_scenario(journey_case):
    m = need("app.engine.lender_metrix.adapter")
    policy = need("app.engine.pricing.rate_policy")
    c, state, now, x = setup(journey_case)
    pc = state.get("pricingControls") or {}
    controls = {
        "brokerage": pc.get("brokerage", policy.CONTROLS["brokerage"]["default"]),
        "rateFlex": pc.get("rateFlex", policy.CONTROLS["rateFlex"]["default"]),
    }
    got = m.to_scenario(copy.deepcopy(x["profile"]), copy.deepcopy(x["income"]), copy.deepcopy(x["svcBase"]),
                        copy.deepcopy(x["score"]), controls, copy.deepcopy(x["business"]), now)
    assert_same({"scenario": x["scenario"], "assumptions": x["assumptions"]}, got, "scenario")


def test_lm(journey_case):
    lm = need("app.engine.lender_metrix.engine")
    c, state, now, x = setup(journey_case)
    if not x["scenario"].get("product"):
        pytest.skip("no matrix product (unsecured business)")
    if isinstance(x["lm"], dict) and "error" in x["lm"]:
        with pytest.raises(Exception, match=x["lm"]["error"].replace(".", r"\.")):
            lm.match(copy.deepcopy(x["scenario"]))
        return
    assert_same(x["lm"], lm.match(copy.deepcopy(x["scenario"])), "lm")


def test_assessment(journey_case):
    m = need("app.engine.assess")
    c, state, now, x = setup(journey_case)
    got = m.run_assessment(state, now)
    got["log"] = [{k: v for k, v in e.items() if k != "ms"} for e in got["log"]]
    assert_same(x["assessment"], got, "assessment")


def test_sections(journey_case):
    m = need("app.aion.mapping")
    c, state, now, x = setup(journey_case)
    assert_same(x["sections"], m.build_all_sections(state, copy.deepcopy(x["assessment"]), now), "sections")


def test_missing(journey_case):
    m = need("app.validation.requirements")
    ref = need("app.engine.reference")
    c, state, now, x = setup(journey_case)
    got = {s["id"]: m.missing_for(s["id"], state, copy.deepcopy(x["assessment"]), now) for s in ref.SCREENS}
    assert_same(x["missing"], got, "missing")
