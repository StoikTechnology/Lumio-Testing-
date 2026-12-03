"""
Engine behaviour on fixed borrower scenarios — the regression suite that used to run
against the browser's TypeScript engines (apps/web/tests/engine.test.ts, retired with the
browser copy). Each test pins one documented behaviour of the decision-of-record engines:
finance & tax, income verification, the real lender policy matrix, the single-rate
predictor, manager pricing controls, consumer asset products and the commercial path.

Payslips are given as the extraction the LLM service returns (its rules parser is tested in
services/llm); the two below are what it reads from two ACME Logistics fortnightly payslips.
"""

from __future__ import annotations

import copy
import re
from datetime import datetime
from typing import Any

import pytest

from app.engine.assess import run_assessment
from app.engine.benchmarks import annual_tax
from app.engine.finance import comparison_rate, monthly_repayment
from app.engine.reference import screen_index
from app.engine.serialize import to_jsonable

NOW = datetime(2026, 9, 30)


def _slip(sid: str, pay: str, start: str, end: str, ytd: float) -> dict[str, Any]:
    return {
        "id": sid,
        "fileName": f"{sid}.pdf",
        "status": "extracted",
        "fields": {
            "employer": "ACME Logistics Pty Ltd", "abn": "12345678901", "employeeName": "Jane Smith",
            "periodStart": start, "periodEnd": end, "payDate": pay, "frequency": "fortnightly",
            "grossThisPeriod": 3485, "ytdGross": ytd, "netThisPeriod": 2765, "taxThisPeriod": 720,
            "baseThisPeriod": 3230, "variableThisPeriod": 255, "employmentBasis": "full-time",
        },
        "confidence": 89, "missing": [], "warnings": [], "method": "text-parser",
    }  # fmt: skip


P1 = _slip("p1", "2026-09-17", "2026-08-31", "2026-09-13", 17425)
P2 = _slip("p2", "2026-09-03", "2026-08-17", "2026-08-30", 13940)

BASE: dict[str, Any] = {
    "loanType": "personal", "securityType": "unsecured", "loanAmount": 25000, "loanTerm": 60, "purpose": "debt", "deposit": 0,
    "balloonPct": 0, "relationshipStatus": "single", "dependants": 0, "residency": "citizen", "employmentTypes": ["full-time"],
    "livingStatus": "rent---agent", "incomeTypes": ["wage"], "incomeEntries": {"wage": {"amount": "95000", "frequency": "annually"}},
    "firstName": "Jane", "lastName": "Smith", "dob": "1990-05-03",
    "addresses": [{"years": "4", "months": "2"}], "empHistory": {"full-time": [{"employer": "ACME Logistics", "years": "3", "months": "1"}]},
    "expenses": {"groceries": 900, "utilities": 300, "transport": 250, "health": 200, "entertainment": 250, "clothing": 100, "other": 50},
    "rent": {"sole": "yes", "amount": "550", "frequency": "Weekly"},
    "liabilities": {"creditcard": True, "personalloan": True},
    "liabilitiesData": {
        "creditcard": {"items": {"1": {"cardLimit": "10000", "currentBalance": "3000"}}},
        "personalloan": {"items": {"1": {"currentBalance": "8000", "monthlyRepayments": "350", "consolidate": True}}},
    },
    "realEstateLinks": {}, "uploadedDocs": {}, "bureauScore": 745, "bankConnected": False, "payslips": [],
}  # fmt: skip

CAR = {"loanType": "car", "vehicleCondition": "used", "purchaseType": "dealer", "loanAmount": 40000, "deposit": 5000,
       "incomeEntries": {"wage": {"amount": "115000", "frequency": "annually"}}}  # fmt: skip

BIZ: dict[str, Any] = {
    **BASE, "loanUse": "business", "loanType": "bizvehicle", "loanAmount": 65000, "loanTerm": 60, "deposit": 0,
    "vehicleCondition": "new", "purchaseType": "dealer", "incomeTypes": [], "incomeEntries": {}, "liabilities": {},
    "liabilitiesData": {}, "bankConnected": True, "bankConduct": "clean", "equipmentClass": "primary", "businessPurpose": "workingcapital",
    "business": {"structure": "company", "abn": "10612345678", "acn": "612345678", "entityName": "HARBOURLINE LOGISTICS PTY LTD",
                 "abnStatus": "Active", "abnRegisteredFrom": "2019-03-14", "gstRegistered": True, "gstRegisteredFrom": "2019-04-01",
                 "lookupSource": "demo", "premises": "leased"},  # as journey.harden sets it
    "directors": [
        {"id": "a", "name": "Jane Smith", "role": "Director", "shareholding": 60, "guarantor": True, "isApplicant": True,
         "invite": {"status": "completed", "summary": {"homeowner": True, "residency": "citizen", "age": 41}}},
        {"id": "b", "name": "Michael Chen", "role": "Director", "shareholding": 40, "guarantor": True,
         "invite": {"status": "completed", "summary": {"homeowner": False, "residency": "pr", "age": 37}}},
    ],
    "businessFinancials": {"turnover": "1200000", "netProfit": "140000", "depreciation": "30000", "interestPaid": "12000",
                           "addbacks": "0", "basLodged": True, "atoDebt": "", "atoPlan": None},
    "businessAssets": [], "businessLiabilities": [{"id": "1", "type": "equipment", "balance": "40000", "monthly": "1100"}],
}  # fmt: skip


def run(patch: dict[str, Any] | None = None) -> dict[str, Any]:
    return to_jsonable(run_assessment(copy.deepcopy({**BASE, **(patch or {})}), NOW))


def find(a: dict[str, Any], name: str) -> dict[str, Any]:
    return next(r for r in a["results"] if r["lender"]["displayName"] == name)


def rule(r: dict[str, Any], rid: str) -> dict[str, Any] | None:
    return next((x for x in r["rules"] if x["id"] == rid), None)


# ── finance & tax ───────────────────────────────────────────────────────────
def test_fy2026_27_tax_on_80k_includes_medicare():
    assert annual_tax(80000) == 16120


def test_no_fee_loan_comparison_rate_equals_headline_rate():
    assert comparison_rate(9.99, {"amount": 30000, "months": 60}, 0, 0) == 9.99


def test_fees_lift_comparison_rate():
    assert comparison_rate(8.49, {"amount": 30000, "months": 60}, 195, 8) > 9


def test_principal_and_interest_repayment():
    assert abs(monthly_repayment(25000, 9.49, 60) - 525) < 2


# ── income verification ─────────────────────────────────────────────────────
def test_no_payslips_is_unverified_and_assessed_on_declared_income():
    a = run()
    assert a["income"]["status"] == "unverified"
    assert a["income"]["assessedAnnual"] == 95000


def test_payslips_within_5pct_verify_and_the_lower_figure_is_used():
    a = run({"payslips": [P1, P2]})
    assert round(a["income"]["verifiedAnnual"]) == 90610
    assert abs(a["income"]["variancePct"]) < 5
    assert round(a["income"]["assessedAnnual"]) <= 90610


def test_overstated_income_is_a_mismatch():
    a = run({"incomeEntries": {"wage": {"amount": "120000", "frequency": "annually"}}, "payslips": [P1, P2]})
    assert a["income"]["status"] == "mismatch"


# ── Lender Metrix (real lender policy) ──────────────────────────────────────
def test_personal_loan_screens_its_panel():
    assert sorted(r["lender"]["name"] for r in run()["results"]) == ["Alex Bank", "Latitude", "NOW Finance", "Wisr"]


def test_baseline_shortlists_a_priced_lender():
    a = run()
    assert a["recommendation"]["status"] == "conditional"
    assert a["best"]["offer"]["rate"] > 0


def test_wisr_pricing_band_follows_the_equifax_score_band():
    assert find(run({"bureauScore": 745}), "Wisr")["offer"]["band"] == [10.74, 14.04]
    assert find(run({"bureauScore": 500}), "Wisr")["offer"]["band"] == [22.14, 24.59]


def test_approval_likelihood_is_a_labelled_uncalibrated_estimate():
    a = run({"incomeEntries": {"wage": {"amount": "120000", "frequency": "annually"}}})
    assert all(r["metrix"]["approvalProbability"] is None for r in a["results"])
    assert all(r["likelihood"]["calibrated"] is False and 3 <= r["likelihood"]["pct"] <= 92 for r in a["results"])
    assert all(r["likelihood"]["pct"] <= 5 for r in a["results"] if r["decision"] == "decline")
    assert a["live"]["lenders"] and all(x["rate"] and x["monthly"] and x["likelihood"] for x in a["live"]["lenders"])


def test_visa_holders_fall_outside_every_personal_loan_lender():
    a = run({"residency": "visa", "visaExpiry": "2029-01-01"})
    assert a["eligible"] == []
    assert all((rule(r, "residency") or {}).get("result") == "fail" for r in a["results"])
    assert "Wisr" in rule(find(a, "Wisr"), "residency")["sources"][0]["source"]


def test_private_used_car_sale_firstmac_leads_alex_bank_declines():
    a = run({"loanType": "car", "vehicleCondition": "used", "purchaseType": "private", "loanAmount": 40000, "deposit": 5000,
             "incomeEntries": {"wage": {"amount": "115000", "frequency": "annually"}}})  # fmt: skip
    assert re.search("Firstmac", a["best"]["lender"]["name"])
    assert next(r for r in a["results"] if r["lender"]["name"] == "Alex Bank")["decision"] == "decline"
    assert any(x["field"] == "Vehicle age (years)" for x in a["assumptions"])


def test_overstated_income_declines_on_the_house_variance_check():
    a = run({"incomeEntries": {"wage": {"amount": "120000", "frequency": "annually"}}, "payslips": [P1, P2]})
    assert a["income"]["status"] == "mismatch"
    assert a["eligible"] == []
    assert any("Declared vs verified" in f for f in find(a, "Wisr")["failReasons"])


def test_no_income_entered_awaits_income():
    a = run({"incomeTypes": [], "incomeEntries": {}})
    assert a["recommendation"]["status"] == "incomplete"
    assert a["eligible"] == []


def test_consolidated_debts_are_excluded_from_house_commitments():
    r = run()["eligible"][0]
    assert not r["svc"].get("business")
    assert next(c for c in r["svc"]["commitments"] if c["type"] == "personalloan")["monthly"] == 0


def test_unserviceable_request_gets_a_concrete_fix_or_shortfall():
    a = run({"loanAmount": 60000, "incomeEntries": {"wage": {"amount": "60000", "frequency": "annually"}}})
    assert a["recommendation"]["status"] == "no_match"
    assert len(a["recommendation"]["suggestion"]) > 40


# ── rate predictor (single rate per lender) ─────────────────────────────────
def test_every_priced_lender_gets_one_rate_inside_its_band():
    for r in (x for x in run()["results"] if x.get("offer")):
        o = r["offer"]
        assert isinstance(o["rate"], (int, float))
        assert o["band"][0] - 1e-9 <= o["rate"] <= o["band"][1] + 1e-9, r["lender"]["displayName"]


def test_now_finance_band_becomes_a_single_call_that_moves_with_risk():
    strong = find(run({"bureauScore": 880, "livingStatus": "mortgage", "rent": {}}), "NOW Finance")["offer"]["rate"]
    weak = find(run({"bureauScore": 560, "employmentTypes": ["casual"], "empHistory": {"casual": [{"employer": "Cafe", "years": "0", "months": "8"}]},
                     "bankConnected": False}), "NOW Finance")["offer"]["rate"]  # fmt: skip
    assert strong < weak


def test_better_evidence_lowers_the_rate():
    declared = find(run({"incomeEntries": {"wage": {"amount": "90000", "frequency": "annually"}}}), "Wisr")["offer"]["rate"]
    verified = find(run({"incomeEntries": {"wage": {"amount": "90000", "frequency": "annually"}}, "payslips": [P1, P2]}), "Wisr")["offer"][
        "rate"
    ]
    assert verified < declared


def test_scorecard_grades_strong_homeowner_and_weak_casual_renter():
    strong = run({"bureauScore": 880, "livingStatus": "mortgage", "rent": {}, "payslips": [P1, P2],
                  "incomeEntries": {"wage": {"amount": "90000", "frequency": "annually"}}, "loanType": "car", "vehicleCondition": "new",
                  "deposit": 10000, "loanAmount": 35000})  # fmt: skip
    weak = run({"bureauScore": 540, "employmentTypes": ["casual"], "empHistory": {"casual": [{"employer": "Cafe", "years": "0", "months": "4"}]},
                "bankConnected": False})  # fmt: skip
    assert strong["pricing"]["grade"]["id"] in ("A", "B")
    assert weak["pricing"]["grade"]["id"] in ("D", "E")


def test_calibration_three_quotes_above_prediction_shift_the_next_call():
    base = find(run(), "Wisr")
    key, p = base["prediction"]["key"], base["prediction"]["rate"]
    after = find(run({"quoteLog": [{"key": key, "predicted": p, "actual": p + 0.4} for _ in range(3)]}), "Wisr")["prediction"]
    assert after["calibration"]["applied"]
    assert abs(after["rate"] - min(base["offer"]["band"][1], p + 0.4)) < 0.011
    assert abs(after["expectedError"] - 0.4) < 1e-9


def test_inferred_grades_unlock_pepper_and_liberty_pricing_for_car_loans():
    a = run({"loanType": "car", "vehicleCondition": "used", "purchaseType": "dealer", "loanAmount": 40000, "deposit": 5000})
    assert find(a, "Pepper Money").get("offer") and find(a, "Liberty").get("offer")
    assert find(a, "Pepper Money")["prediction"]["proxy"]


def test_calibration_keys_keep_firstmac_fixed_and_variable_separate():
    a = run({"loanType": "car", "vehicleCondition": "used", "purchaseType": "dealer", "loanAmount": 40000, "deposit": 5000})
    keys = {r["prediction"]["key"] for r in a["results"] if r["lender"]["name"] == "Firstmac"}
    assert len(keys) == 2


# ── manager controls (brokerage & rate flex) ────────────────────────────────
def test_brokerage_above_a_lender_cap_is_charged_at_the_cap():
    a = run({**CAR, "pricingControls": {"brokerage": 1990, "rateFlex": 0}})
    fm = find(a, "Firstmac Variable")
    assert fm["offer"]["brokerage"] == 1210 and fm["offer"]["brokerageCap"] == 1210
    assert find(a, "Branded Financial Services")["offer"]["brokerage"] == 1650
    assert fm["decision"] != "decline"


def test_brokerage_is_financed_and_lifts_repayment_and_comparison_rate():
    lo = find(run({**CAR, "pricingControls": {"brokerage": 450, "rateFlex": 0}}), "Pepper Money")["offer"]
    hi = find(run({**CAR, "pricingControls": {"brokerage": 1990, "rateFlex": 0}}), "Pepper Money")["offer"]
    assert hi["principal"] - lo["principal"] == 1540
    assert hi["comp"] > lo["comp"] and hi["monthly"] > lo["monthly"]


def test_rate_flex_reduces_the_rate_never_below_the_lender_floor():
    a = run({**CAR, "pricingControls": {"brokerage": 990, "rateFlex": 2}})
    now, fm = find(a, "NOW Finance")["offer"], find(a, "Firstmac Variable")["offer"]
    assert abs(now["predictedRate"] - now["rate"] - 2) < 0.011
    assert fm["rate"] == fm["band"][0] and fm["flexLimited"] == "floor"


def test_rate_flex_is_blocked_for_grade_e():
    a = run({"bureauScore": 480, "employmentTypes": ["casual"], "empHistory": {"casual": [{"employer": "Cafe", "years": "0", "months": "3"}]},
             "bankConnected": False, "livingStatus": "boarding", "pricingControls": {"brokerage": 990, "rateFlex": 1}})  # fmt: skip
    assert a["pricing"]["grade"]["id"] == "E"
    assert all(r["offer"]["flex"] == 0 for r in a["results"] if r.get("offer"))


# ── consumer asset products ─────────────────────────────────────────────────
def test_caravan_motorbike_and_motorhome_screen_their_matrix_products():
    asset = {"loanAmount": 45000, "deposit": 5000, "vehicleCondition": "new", "purchaseType": "dealer",
             "incomeEntries": {"wage": {"amount": "125000", "frequency": "annually"}}}  # fmt: skip
    cv, mb, mh = (run({**asset, "loanType": t}) for t in ("caravan", "motorbike", "motorhome"))
    assert (cv["scenario"]["product"], mb["scenario"]["product"], mh["scenario"]["product"]) == ("caravan", "motorbike", "caravan")
    assert any("Motorhome" in x["field"] for x in mh["assumptions"])
    assert cv["eligible"] and mb["results"]


def test_vehicle_year_and_odometer_replace_the_matrix_assumptions():
    a = run(
        {**CAR, "vehicleFound": True, "vehicle": {"year": 2021, "make": "Toyota", "model": "HiLux", "badge": "SR5", "odometer": "64000"}}
    )
    assert a["scenario"]["buildYear"] == 2021 and a["scenario"]["odometer"] == 64000
    assert not any(re.search(r"age \(years\)|Odometer", x["field"]) for x in a["assumptions"])


# ── commercial ──────────────────────────────────────────────────────────────
def test_business_vehicle_uses_commercial_matrix_dscr_and_commercial_scorecard():
    a = run(BIZ)
    assert a["scenario"]["product"] == "commercial"
    assert a["scenario"]["gstRegistered"] == "yes" and a["scenario"]["abnMonths"] >= 80
    assert a["business"]["svc"]["mode"] == "dscr"
    assert abs(a["business"]["profile"]["financials"]["ebitda"] - 182000) < 1
    assert a["pricing"]["business"] and any(f["label"] == "Time trading" for f in a["pricing"]["factors"])
    assert a["best"], "shortlists a commercial lender"
    assert (rule(a["best"], "b-dscr") or {}).get("result") == "pass"
    assert a["best"]["lender"]["name"] in ("Pepper Money", "Liberty", "Branded Financial Services")


def test_dscr_below_house_minimum_declines():
    a = run({**BIZ, "loanAmount": 400000,
             "businessFinancials": {**BIZ["businessFinancials"], "netProfit": "20000", "depreciation": "0", "interestPaid": "0"}})  # fmt: skip
    assert a["business"]["svc"]["dscr"] < 1.25
    assert all(r["decision"] == "decline" for r in a["results"])
    assert any("Debt-service cover" in f for f in a["results"][0]["failReasons"])


def test_no_financials_low_doc_when_abn_and_gst_24m_pending_otherwise():
    none = {**BIZ["businessFinancials"], "turnover": "", "netProfit": ""}
    assert run({**BIZ, "businessFinancials": none})["business"]["svc"]["mode"] == "lowdoc"
    young = run({**BIZ, "businessFinancials": none,
                 "business": {**BIZ["business"], "abnRegisteredFrom": "2025-06-01", "gstRegisteredFrom": "2025-06-01"}})  # fmt: skip
    assert young["business"]["svc"]["mode"] == "pending"
    assert young["recommendation"]["status"] == "incomplete"


def test_outstanding_director_profiles_and_ato_debt_without_a_plan_are_flagged():
    a = run({**BIZ, "directors": [BIZ["directors"][0], {**BIZ["directors"][1], "invite": {"status": "invited"}}],
             "businessFinancials": {**BIZ["businessFinancials"], "atoDebt": "25000", "atoPlan": False}})  # fmt: skip
    r = a["results"][0]
    assert (rule(r, "b-profiles") or {}).get("result") == "pending"
    assert (rule(r, "b-ato") or {}).get("result") == "fail"


def test_equipment_screens_pepper_unsecured_business_routes_to_quote():
    eq = run({**BIZ, "loanType": "equipment"})
    assert eq["scenario"]["product"] == "equipment"
    assert all(r["lender"]["name"] == "Pepper Money" for r in eq["results"])
    un = run({**BIZ, "loanType": "bizunsecured"})
    assert un["noPolicy"] is True and un["results"] == [] and un["recommendation"]["status"] == "quote"


def test_balloons_apply_to_business_assets_only():
    car = run(
        {"loanType": "car", "vehicleCondition": "new", "purchaseType": "dealer", "loanAmount": 40000, "deposit": 5000, "balloonPct": 30}
    )
    assert car["profile"]["loan"]["balloonPct"] == 0
    van, flat = run({**BIZ, "balloonPct": 30}), run(BIZ)
    assert van["profile"]["loan"]["balloonPct"] == 30
    assert van["best"]["offer"]["monthly"] < flat["best"]["offer"]["monthly"]


def test_doc_path_low_lite_full():
    none = {**BIZ["businessFinancials"], "turnover": "", "netProfit": ""}
    assert run({**BIZ, "businessFinancials": none})["business"]["svc"]["docPath"]["id"] == "low"
    no_prop = [{**d, "invite": {**d["invite"], "summary": {**d["invite"]["summary"], "homeowner": False}}} for d in BIZ["directors"]]
    lite = run({**BIZ, "directors": no_prop, "loanAmount": 120000, "businessFinancials": none})["business"]["svc"]["docPath"]
    assert lite["id"] == "lite" and "property-backed" in lite["upgrade"]
    young = run({**BIZ, "business": {**BIZ["business"], "abnRegisteredFrom": "2025-06-01", "gstRegisteredFrom": "2025-06-01"}})
    assert young["business"]["svc"]["docPath"]["id"] == "full"
    assert run({**BIZ, "loanType": "bizunsecured", "loanAmount": 250000})["business"]["svc"]["docPath"]["id"] == "full"


def test_applicant_director_completes_their_profile_in_the_application():
    me = {**BIZ["directors"][0], "invite": None}
    fresh = run({**BIZ, "directors": [me, BIZ["directors"][1]], "completedScreens": []})
    assert fresh["business"]["profile"]["directors"][0]["status"] == "not_started"
    done = run({**BIZ, "directors": [me, BIZ["directors"][1]], "livingStatus": "mortgage",
                "completedScreens": [screen_index(s) for s in ("profile", "income", "assets", "liabilities", "expenses")]})  # fmt: skip
    assert done["business"]["profile"]["directors"][0]["status"] == "completed"
    assert done["business"]["profile"]["homeowner"] is True


# ── household & ledger ──────────────────────────────────────────────────────
def test_partner_income_shares_living_expenses():
    a = run({"relationshipStatus": "married", "partnerSupport": True,
             "partner": {"firstName": "Sam", "lastName": "Smith", "income": "95000", "frequency": "annually"}})  # fmt: skip
    assert a["profile"]["expenses"]["sharePct"] == 50
    b = run({"relationshipStatus": "married", "partnerSupport": True,
             "partner": {"firstName": "Sam", "lastName": "Smith", "income": "31667", "frequency": "annually"}})  # fmt: skip
    assert b["profile"]["expenses"]["sharePct"] == 75
    applicant = next(g for g in a["ledger"] if g["id"] == "applicant")
    assert any("Partner's income" in (r["label"] or "") for r in applicant["rows"])


def test_joint_applicant_is_status_only_and_adds_a_condition_until_complete():
    a = run({**CAR, "relationshipStatus": "defacto", "jointApplicant": True,
             "joint": {"name": "Sam Smith", "token": "x", "invite": {"status": "in_progress", "progress": 40}}})  # fmt: skip
    applicant = next(g for g in a["ledger"] if g["id"] == "applicant")
    assert any(r["label"] == "Joint applicant" and "in progress 40%" in str(r["value"]) for r in applicant["rows"])
    if a["recommendation"]["status"] == "conditional":
        assert any("Joint applicant" in c for c in a["recommendation"]["conditions"])


@pytest.mark.parametrize("statuses", [r"Completed|Link sent|In progress|Opened|Not invited|Not started"])
def test_business_ledger_shows_directors_as_status_only(statuses):
    a = run(BIZ)
    g = next((x for x in a["ledger"] if x["id"] == "directors"), None)
    assert g and all(re.search(statuses, str(r["value"])) for r in g["rows"])
    assert not any(x["id"] in ("income", "expenses") for x in a["ledger"])


# ── ABN verification (journey.harden sets lookupSource; the engines only trust the server's value) ──
def _biz(**business: Any) -> dict[str, Any]:
    return to_jsonable(run_assessment(copy.deepcopy({**BIZ, "business": {**BIZ["business"], **business}}), NOW))


def _abn_rule(a: dict[str, Any]) -> dict[str, Any]:
    return next(r for r in a["results"][0]["rules"] if r["id"] == "b-abn")


@pytest.mark.parametrize("source", ["abr", "demo"])
def test_server_verified_abn_counts(source):
    a = _biz(lookupSource=source)
    p = a["business"]["profile"]
    assert p["lookedUp"] is True and p["abnStatus"] == "Active" and p["abnMonths"] > 24 and p["gstRegistered"] is True
    assert _abn_rule(a)["result"] == "pass"


@pytest.mark.parametrize("source", ["unverified", "manual", "Demo register", "ABR", ""])
def test_abn_facts_without_server_verification_are_unknown(source):
    a = _biz(lookupSource=source)
    p = a["business"]["profile"]
    assert p["lookedUp"] is False and p["abnStatus"] == "" and p["abnMonths"] is None and p["gstRegistered"] is False
    r = _abn_rule(a)
    assert r["result"] == "pending" and r["actual"] == "Not verified on the ABR", "never 'Active ABN confirmed'"
    assert not any(x["id"] == "b-abnage" for x in a["results"][0]["rules"]), "ABN age unknown — no time-trading pass"
    assert a["business"]["svc"]["docPath"]["id"] == "full"


def test_cancelled_abn_fails_even_when_verified():
    assert _abn_rule(_biz(lookupSource="abr", abnStatus="Cancelled"))["result"] == "fail"
