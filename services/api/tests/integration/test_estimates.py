"""Live estimates: the browser has no engines, so every figure the journey and the staff
console show comes from these endpoints. Covers the customer view (and what it must never
contain), the Redis result cache, application-scoped estimates with verified data, the
staff assessment with what-ifs, and the panel-lender reference."""

import copy

import pytest

from app.services.customer_view import ESTIMATE_RATE

from .conftest import BROKER, STAFF, auth, fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")

INTERNAL = ("results", "eligible", "declined", "quoteRequired", "best", "pricing", "ledger", "scenario", "assumptions", "log")


async def start(api, loan_use="personal"):
    r = await api.post("/v1/applications", json={"loanUse": loan_use, "product": "personal"})
    assert r.status_code == 201, r.text
    return r.json()["applicationId"], r.json()["resumeToken"]


def strip_unsaved(state):
    s = copy.deepcopy(state)
    for k in ("payslips", "bureauScore", "bankConnected", "bankConduct", "uploadedDocs"):
        s.pop(k, None)
    return s


async def test_anonymous_estimate_is_the_customer_view(api):
    r = await api.post("/v1/estimate", json={"state": fixture_state("usedcar-private")})
    assert r.status_code == 200, r.text
    a = r.json()
    assert a["engine"] == "python" and a["live"]["lenders"] and a["cards"]
    for k in INTERNAL:
        assert k not in a, k
    assert not {"bureau", "bank", "documents"} & set(a["profile"])
    assert a["counts"]["panel"] >= a["counts"]["matches"] >= 1
    assert a["profile"]["loan"]["productLabel"] and a["serviceability"]["hem"] > 0
    assert a["income"]["status"] == "unverified", "an anonymous estimate never trusts browser-supplied payslips"
    rep = a["repayment"]
    assert rep["predicted"] and rep["lender"] == a["live"]["lenders"][0]["displayName"]
    assert rep["repayments"]["weekly"] == pytest.approx(a["live"]["lenders"][0]["monthly"] * 12 / 52)
    assert rep["compBench"] == {"amount": 30000, "months": 60}


async def test_estimate_ignores_customer_supplied_verification_and_pricing(api):
    s = fixture_state("strong")
    s.update(bureauScore=1100, bankConnected=True, bankConduct="clean", pricingControls={"brokerage": 450, "rateFlex": 2})
    a = (await api.post("/v1/estimate", json={"state": s})).json()
    assert a["income"]["status"] == "unverified"
    assert "controls" not in a, "pricing controls are never shown to the customer"
    assert all(c["brokerageNum"] != 450 for c in a["cards"]), "the server's brokerage, not the browser's"


async def test_estimate_cache_hit_and_miss(api):
    s = fixture_state("caravan")
    first = await api.post("/v1/estimate", json={"state": s})
    again = await api.post("/v1/estimate", json={"state": s})
    assert first.headers["X-Assessment-Cache"] == "miss"
    assert again.headers["X-Assessment-Cache"] == "hit"
    assert again.json() == first.json()

    changed = await api.post("/v1/estimate", json={"state": {**s, "loanAmount": 70000}})
    assert changed.headers["X-Assessment-Cache"] == "miss", "a new answer re-runs the engines"

    # Pricing controls are part of the key: a manager change is never served a stale result.
    r = await api.put("/v1/staff/pricing-controls", headers=STAFF, json={"brokerage": 1490, "rateFlex": 0.5})
    assert r.status_code == 200
    after = await api.post("/v1/estimate", json={"state": s})
    assert after.headers["X-Assessment-Cache"] == "miss"
    assert after.json()["cards"] and all(c["brokerageNum"] == 1490 for c in after.json()["cards"])
    await api.put("/v1/staff/pricing-controls", headers=STAFF, json={"brokerage": 990, "rateFlex": 0})


async def test_illustrative_repayment_before_any_lender_is_priced(api):
    s = {**fixture_state("no-income-yet"), "loanTerm": 60, "loanAmount": 20000}
    a = (await api.post("/v1/estimate", json={"state": s})).json()
    rep = a["repayment"]
    if a["live"]["lenders"]:
        pytest.skip("fixture priced a lender")
    assert rep["predicted"] is False and rep["lender"] is None
    assert rep["rate"] == ESTIMATE_RATE, "illustrative rate until a lender is priced (app/services/customer_view.py)"
    assert rep["comp"] > rep["rate"], "brokerage counts in the comparison rate"
    assert rep["repayments"]["monthly"] > rep["repayments"]["fortnightly"] > rep["repayments"]["weekly"] > 0

    no_term = (await api.post("/v1/estimate", json={"state": {**s, "loanTerm": None}})).json()["repayment"]
    assert no_term["repayments"] == {"weekly": 0, "fortnightly": 0, "monthly": 0}


async def test_business_estimate_shows_directors_as_status_only(api):
    a = (await api.post("/v1/estimate", json={"state": fixture_state("biz-van")})).json()
    b = a["business"]
    assert a["serviceability"] is None and b["svc"]["mode"] == "dscr"
    assert b["svc"]["minDscr"] == 1.25 and b["svc"]["dscrOk"] is (b["svc"]["dscr"] >= 1.25)
    assert b["profile"]["directors"] and all("summary" not in d for d in b["profile"]["directors"])
    assert a["repayment"]["business"] is True


async def test_application_estimate_uses_verified_payslips(api, fake_llm):
    app_id, token = await start(api)
    state = strip_unsaved(fixture_state("strong"))
    assert (await api.post(f"/v1/applications/{app_id}/estimate", json={"state": state})).status_code == 401

    before = (await api.post(f"/v1/applications/{app_id}/estimate", headers=auth(token), json={"state": state})).json()
    assert before["income"]["status"] == "unverified"
    for i in range(2):
        r = await api.post(
            f"/v1/applications/{app_id}/documents",
            headers=auth(token),
            data={"kind": "payslips"},
            files={"file": (f"payslip-{i}.pdf", b"%PDF-1.4 test", "application/pdf")},
        )
        assert r.status_code == 201
    after = await api.post(f"/v1/applications/{app_id}/estimate", headers=auth(token), json={"state": state})
    assert after.headers["X-Assessment-Cache"] == "miss", "new documents change the hardened state"
    assert after.json()["income"]["status"] in ("verified", "variance")
    assert all(c["status"] for c in after.json()["income"]["checks"])


async def test_staff_assess_full_assessment_and_customer_view(api):
    s = fixture_state("strong")
    assert (await api.post("/v1/staff/assess", json={"state": s})).status_code == 401
    r = await api.post("/v1/staff/assess", headers=BROKER, json={"state": s})
    assert r.status_code == 200, r.text
    body = r.json()
    a = body["assessment"]
    assert a["results"] and a["ledger"] and a["pricing"]["grade"]["id"] and a["log"]
    assert [c["id"] for c in body["customer"]["cards"]] == [c["id"] for c in a["cards"]]
    assert "results" not in body["customer"] and "controls" not in body["customer"]
    assert a["cards"][0]["conductNote"] and "conductNote" not in body["customer"]["cards"][0], "staff keep the full card"
    again = await api.post("/v1/staff/assess", headers=BROKER, json={"state": s})
    assert again.json()["cached"] is True and again.json()["durationMs"] == 0


async def test_staff_what_if_overrides_external_data_for_one_run(api):
    s = fixture_state("strong")
    slips = s["payslips"]
    base = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": s})).json()["assessment"]
    assert base["income"]["status"] == "unverified" and base["profile"]["bureau"]["score"] is None

    what_if = {"bureauScore": 880, "bankConnected": True, "bankConduct": "clean", "payslips": slips}
    w = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": s, "whatIf": what_if})).json()["assessment"]
    assert w["profile"]["bureau"]["score"] == 880
    assert w["income"]["status"] in ("verified", "variance")
    assert w["profile"]["bank"]["connected"] is True

    bad = await api.post("/v1/staff/assess", headers=STAFF, json={"state": s, "whatIf": {"bankConduct": "fraud"}})
    assert bad.status_code == 422
    missing = await api.post("/v1/staff/assess", headers=STAFF, json={"state": s, "applicationId": "LUM_nope"})
    assert missing.status_code == 404


async def test_staff_assess_with_application_uses_its_documents(api, fake_llm):
    app_id, token = await start(api)
    await api.post(
        f"/v1/applications/{app_id}/documents",
        headers=auth(token),
        data={"kind": "payslips"},
        files={"file": ("payslip.pdf", b"%PDF-1.4 test", "application/pdf")},
    )
    s = strip_unsaved(fixture_state("strong"))
    a = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": s, "applicationId": app_id})).json()["assessment"]
    assert len(a["profile"]["documents"]["payslips"]) == 1


async def test_panel_lenders_reference(api):
    r = await api.get("/v1/reference/panel-lenders")
    assert r.status_code == 200
    p = r.json()["products"]
    assert sorted(p["personal"]) == ["Alex Bank", "Latitude", "NOW Finance", "Wisr"]
    assert p["equipment"] == ["Pepper Money"]
    assert "public" in r.headers["Cache-Control"]
