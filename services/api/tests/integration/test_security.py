"""The API must not trust the browser for anything that affects the decision."""

import copy

import pytest

from app.core.config import get_settings

from .conftest import BROKER, STAFF, auth, fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")


async def start(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    return r.json()["applicationId"], r.json()["resumeToken"]


async def put(api, app_id, token, screen, state, **kw):
    return await api.put(
        f"/v1/applications/{app_id}/journey",
        headers={**auth(token), **kw.pop("headers", {})},
        json={"screen": screen, "state": state, **kw},
    )


async def test_auth_required(api):
    app_id, token = await start(api)
    assert (await api.get(f"/v1/applications/{app_id}")).status_code == 401
    assert (await api.get(f"/v1/applications/{app_id}", headers=auth("wrong"))).status_code == 401
    assert (await api.get("/v1/applications/LUM_nope", headers=auth(token))).status_code == 401
    assert (await api.get("/v1/staff/applications")).status_code == 401
    assert (await api.get("/v1/portal", headers={"X-Party-Token": "nope"})).status_code == 401


async def test_customer_cannot_set_pricing_score_or_verification(api):
    app_id, token = await start(api)
    s = fixture_state("strong")
    s.update(
        pricingControls={"brokerage": 0, "rateFlex": 2},
        bureauScore=1200,
        bankConnected=True,
        bankConduct="clean",
        uploadedDocs={"payslips": True, "licence": True},
    )
    r = await put(api, app_id, token, "loanuse", s)
    a = r.json()["assessment"]
    assert "controls" not in a, "pricing controls are never shown to the customer"
    assert a["cards"] and all(c["brokerageNum"] == 990 for c in a["cards"]), "server pricing controls win"

    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    prof = detail["assessment"]["profile"]
    assert prof["bureau"]["score"] is None, "no credit report yet → no score, whatever the browser says"
    assert prof["bank"]["connected"] is False
    assert prof["documents"]["payslips"] == [] and prof["documents"]["uploaded"] == {}, "fabricated payslips ignored"


async def test_manager_pricing_controls_apply_and_are_role_gated(api):
    body = {"brokerage": 1490, "rateFlex": 0.5, "brokerageLocked": True, "rateFlexLocked": False}
    assert (await api.put("/v1/staff/pricing-controls", headers=BROKER, json=body)).status_code == 403
    assert (await api.put("/v1/staff/pricing-controls", headers=STAFF, json={**body, "rateFlex": 3})).status_code == 422
    r = await api.put("/v1/staff/pricing-controls", headers=STAFF, json=body)
    assert r.status_code == 200 and r.json()["brokerage"] == 1490
    app_id, token = await start(api)
    a = (await put(api, app_id, token, "loanuse", fixture_state("strong"))).json()["assessment"]
    assert a["cards"] and all(c["brokerageNum"] == 1490 for c in a["cards"])
    staff_view = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()["assessment"]
    assert staff_view["controls"] == {"brokerage": 1490, "rateFlex": 0.5}
    await api.put("/v1/staff/pricing-controls", headers=STAFF, json={"brokerage": 990, "rateFlex": 0})


async def test_mandatory_fields_enforced_server_side(api):
    app_id, token = await start(api)
    s = fixture_state("strong")
    s["incomeTypes"], s["incomeEntries"] = ["wage"], {"wage": {"amount": "", "frequency": ""}}
    r = await put(api, app_id, token, "income", s)
    assert r.status_code == 422 and r.json()["error"]["code"] == "incomplete"
    assert r.json()["error"]["details"]


async def test_optimistic_concurrency(api):
    app_id, token = await start(api)
    s = fixture_state("strong")
    v1 = (await put(api, app_id, token, "loanuse", s, stateVersion=0)).json()["stateVersion"]
    assert v1 == 1
    r = await put(api, app_id, token, "eligibility", s, stateVersion=0)
    assert r.status_code == 412 and r.json()["error"]["details"]["current"] == 1


async def test_idempotent_replay(api):
    app_id, token = await start(api)
    s = fixture_state("strong")
    h = {"Idempotency-Key": "abc-123"}
    r1 = await put(api, app_id, token, "loanuse", s, headers=h)
    r2 = await put(api, app_id, token, "loanuse", s, headers=h)
    assert r1.json()["stateVersion"] == r2.json()["stateVersion"] == 1
    assert r2.headers.get("idempotent-replay") == "true"


async def test_credit_file_needs_consent(api):
    app_id, token = await start(api)
    r = await api.post(f"/v1/applications/{app_id}/credit-check", headers=auth(token))
    assert r.status_code == 409 and r.json()["error"]["code"] == "consent_required"


async def test_rate_limit(api, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_create", 3)
    codes = [(await api.post("/v1/applications", json={}, headers={"X-Forwarded-For": "203.0.113.9"})).status_code for _ in range(5)]
    assert codes[:3] == [201, 201, 201] and codes[3] == 429


async def test_sealed_at_rest(api):
    """Personal data never sits in Postgres as plain text."""
    from sqlalchemy import text

    from app.db.session import sessions

    app_id, token = await start(api)
    s = copy.deepcopy(fixture_state("strong"))
    s["lastName"] = "Zyxwvutsrq"
    await put(api, app_id, token, "loanuse", s)
    await put(api, app_id, token, "profile", s)
    r = await api.post(f"/v1/staff/applications/{app_id}/notes", headers=STAFF, json={"body": "Called Ms Zyxwvutsrq re payslips"})
    assert r.status_code == 201
    async with sessions()() as session:
        dump = (await session.execute(text("select row_to_json(t)::text from (select * from application_notes) t"))).scalars().all()
        dump += (await session.execute(text("select row_to_json(t)::text from (select * from applications) t"))).scalars().all()
        dump += (await session.execute(text("select row_to_json(t)::text from (select * from sections) t"))).scalars().all()
        dump += (await session.execute(text("select row_to_json(t)::text from (select * from jobs) t"))).scalars().all()
        dump += (await session.execute(text("select row_to_json(t)::text from (select * from audit_events) t"))).scalars().all()
    assert not any("Zyxwvutsrq" in row for row in dump)


async def test_estimate_endpoint(api):
    r = await api.post("/v1/estimate", json={"state": fixture_state("usedcar-private")})
    assert r.status_code == 200
    assert r.json()["engine"] == "python" and r.json()["live"]["lenders"]


async def test_portal_code_locks_after_five_wrong_attempts(api):
    app_id, token = await start(api)
    r = await api.post(
        f"/v1/applications/{app_id}/parties",
        headers=auth(token),
        json={"partyRef": "joint", "kind": "joint", "name": "Alex Brown", "mobile": "0400333444"},
    )
    link = {"X-Party-Token": r.json()["devPartyToken"]}
    code = r.json()["devCode"]
    wrong = "000000" if code != "000000" else "111111"
    statuses = [(await api.post("/v1/portal/verify", headers=link, json={"code": wrong})).status_code for _ in range(5)]
    assert statuses == [401] * 5
    locked = await api.post("/v1/portal/verify", headers=link, json={"code": code})
    assert locked.status_code == 423, "even the right code is refused once locked"
    # re-sending the invite issues a fresh link + code and invalidates the old link
    r2 = await api.post(
        f"/v1/applications/{app_id}/parties",
        headers=auth(token),
        json={"partyRef": "joint", "kind": "joint", "name": "Alex Brown", "mobile": "0400333444"},
    )
    assert (await api.get("/v1/portal/preview", headers=link)).status_code == 401
    ok = await api.post("/v1/portal/verify", headers={"X-Party-Token": r2.json()["devPartyToken"]}, json={"code": r2.json()["devCode"]})
    assert ok.status_code == 200
