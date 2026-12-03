"""The demo runtime answers exactly as the API does: the same requests go to the real API (Postgres,
Redis, FastAPI) and to the demo runtime, and every response must match — status, error envelope
and body (apart from ids, tokens, timestamps and the engine's run time)."""

from __future__ import annotations

import copy
from typing import Any

import pytest

from app.engine.reference import flow_screens

from .conftest import STAFF, auth, comparable, fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")

CONSUMER_SCREENS = [s["id"] for s in flow_screens("consumer") if s["index"] <= 15]  # loanuse … lenders
BUSINESS_SCREENS = [s["id"] for s in flow_screens("business") if s["index"] <= 15]
# Named journeys plus seeded fuzz cases (contracts/fixtures/engine/journey), personal and business.
ESTIMATES = ["strong", "usedcar-private", "caravan", "couple-partner", "brokerage-flex", "no-income-yet", "empty",
             "biz-van", "biz-lowdoc", "biz-equipment-new-abn", "biz-unsecured", "fuzz-b0003", "fuzz-b0047", "fuzz-c0000"]  # fmt: skip
JOURNEYS = ["strong", "usedcar-private", "caravan", "couple-partner", "biz-van", "biz-director-pending", "fuzz-c0000", "fuzz-b0007"]


def same(real: Any, demo: Any, what: str) -> None:
    assert real.status_code == demo.status_code, f"{what}: API {real.status_code} {real.text[:300]} · demo {demo.status_code} {demo.text[:300]}"
    a, b = comparable(real.json()), comparable(demo.json())
    if a != b:
        diff = _first_difference(a, b)
        raise AssertionError(f"{what}: responses differ at {diff}")


def _first_difference(a: Any, b: Any, at: str = "$") -> str:
    if type(a) is not type(b) and not (isinstance(a, int | float) and isinstance(b, int | float)):
        return f"{at}: {a!r:.120} vs {b!r:.120}"
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                return f"{at}.{k}: only in {'API' if k in a else 'demo'}"
            if a[k] != b[k]:
                return _first_difference(a[k], b[k], f"{at}.{k}")
    if isinstance(a, list):
        if len(a) != len(b):
            return f"{at}: {len(a)} vs {len(b)} items"
        for i, (x, y) in enumerate(zip(a, b, strict=True)):
            if x != y:
                return _first_difference(x, y, f"{at}[{i}]")
    return f"{at}: {a!r:.120} vs {b!r:.120}"


async def both(api, demo, method: str, url: str, **kw: Any):
    return await api.request(method, url, **kw), await demo.request(method, url, **kw)


async def create(client, loan_use: str) -> tuple[str, str]:
    r = await client.post("/v1/applications", json={"loanUse": loan_use, "product": "personal"})
    assert r.status_code == 201, r.text
    return r.json()["applicationId"], r.json()["resumeToken"]


@pytest.mark.parametrize("name", ESTIMATES)
async def test_anonymous_estimate_matches_the_api(api, demo, name):
    body = {"state": fixture_state(name)}
    real, mine = await both(api, demo, "POST", "/v1/estimate", json=body)
    same(real, mine, f"estimate {name}")
    assert mine.headers["X-Assessment-Cache"] == "miss"
    again = await demo.post("/v1/estimate", json=body)
    assert again.headers["X-Assessment-Cache"] == "hit" and comparable(again.json()) == comparable(mine.json())


@pytest.mark.parametrize("name", JOURNEYS)
async def test_journey_saves_match_the_api(api, demo, name):
    """Every screen of the journey saved on both, then the application estimate, status, resume and submit."""
    state = fixture_state(name)
    business = state.get("loanUse") == "business"
    screens = BUSINESS_SCREENS if business else CONSUMER_SCREENS
    ids = {}
    for label, client in (("api", api), ("demo", demo)):
        ids[label] = await create(client, "business" if business else "personal")

    versions: dict[str, int | None] = {"api": None, "demo": None}
    last: dict[str, Any] = {}
    for screen in screens:
        if screen == "lenders" and last.get("api") is not None and last["api"].status_code == 200 and last["api"].json()["assessment"]["cards"]:
            state = {**state, "selectedLender": last["api"].json()["assessment"]["cards"][0]["id"]}
        res = {}
        for label, client in (("api", api), ("demo", demo)):
            app_id, token = ids[label]
            res[label] = await client.put(
                f"/v1/applications/{app_id}/journey", headers=auth(token), json={"screen": screen, "state": state, "stateVersion": versions[label]}
            )
            if res[label].status_code == 200:
                versions[label] = res[label].json()["stateVersion"]
        same(res["api"], res["demo"], f"{name} · PUT /journey {screen}")
        last = res

    probe = copy.deepcopy(state)
    probe["loanAmount"] = (probe.get("loanAmount") or 20000) + 1500
    for method, path, kw in (
        ("POST", "/estimate", {"json": {"state": probe}}),
        ("GET", "", {}),
        ("GET", "/journey", {}),
        ("POST", "/credit-check", {}),
        ("POST", "/submit", {"json": {"selectedLenderId": state.get("selectedLender")}}),
        ("GET", "", {}),
        ("PUT", "/journey", {"json": {"screen": "profile", "state": state}}),  # locked after submission (409)
    ):
        real = await api.request(method, f"/v1/applications/{ids['api'][0]}{path}", headers=auth(ids["api"][1]), **kw)
        mine = await demo.request(method, f"/v1/applications/{ids['demo'][0]}{path}", headers=auth(ids["demo"][1]), **kw)
        same(real, mine, f"{name} · {method} {path or '/'}")


async def test_verified_payslips_and_documents_match_the_api(api, demo, fake_llm, demo_fake_llm):
    """Uploaded payslips (the same stand-in extraction on both) verify income identically."""
    state = fixture_state("strong")
    for k in ("payslips", "bureauScore", "bankConnected", "bankConduct", "uploadedDocs"):
        state.pop(k, None)
    (a_id, a_tok), (d_id, d_tok) = await create(api, "personal"), await create(demo, "personal")
    for i in range(2):
        files = {"file": (f"payslip-{i}.pdf", b"%PDF-1.4 test", "application/pdf")}
        real = await api.post(f"/v1/applications/{a_id}/documents", headers=auth(a_tok), data={"kind": "payslips"}, files=files)
        mine = await demo.post(f"/v1/applications/{d_id}/documents", headers=auth(d_tok), data={"kind": "payslips"}, files=files)
        assert real.status_code == mine.status_code == 201
        assert {k: v for k, v in real.json().items() if k not in ("documentId", "uploadedAt")} == {
            k: v for k, v in mine.json().items() if k not in ("documentId", "uploadedAt")
        }
    real = await api.post(f"/v1/applications/{a_id}/estimate", headers=auth(a_tok), json={"state": state})
    mine = await demo.post(f"/v1/applications/{d_id}/estimate", headers=auth(d_tok), json={"state": state})
    same(real, mine, "application estimate with verified payslips")
    assert mine.json()["income"]["status"] in ("verified", "variance")

    # other kinds are stored without extraction; listing and removing match
    files = {"file": ("licence.png", b"\x89PNG\r\n\x1a\n demo", "image/png")}
    real = await api.post(f"/v1/applications/{a_id}/documents", headers=auth(a_tok), data={"kind": "id-front"}, files=files)
    mine = await demo.post(f"/v1/applications/{d_id}/documents", headers=auth(d_tok), data={"kind": "id-front"}, files=files)
    assert real.status_code == mine.status_code == 201 and mine.json()["extraction"] is None
    listed = [(await c.get(f"/v1/applications/{i}/documents", headers=auth(t))).json() for c, i, t in ((api, a_id, a_tok), (demo, d_id, d_tok))]
    assert [(d["kind"], d["owner"], d["fileName"], d["size"]) for d in listed[0]] == [(d["kind"], d["owner"], d["fileName"], d["size"]) for d in listed[1]]
    real = await api.delete(f"/v1/applications/{a_id}/documents/{listed[0][-1]['documentId']}", headers=auth(a_tok))
    mine = await demo.delete(f"/v1/applications/{d_id}/documents/{listed[1][-1]['documentId']}", headers=auth(d_tok))
    assert real.status_code == mine.status_code == 204
    for client, i, t in ((api, a_id, a_tok), (demo, d_id, d_tok)):
        assert len((await client.get(f"/v1/applications/{i}/documents", headers=auth(t))).json()) == 2
    # wrong type / unknown document: same errors
    for bad in ({"data": {"kind": "payslips"}, "files": {"file": ("x.exe", b"MZ", "application/x-msdownload")}},
                {"data": {"kind": "Payslip!"}, "files": {"file": ("x.pdf", b"%PDF", "application/pdf")}}):  # fmt: skip
        real = await api.post(f"/v1/applications/{a_id}/documents", headers=auth(a_tok), **bad)
        mine = await demo.post(f"/v1/applications/{d_id}/documents", headers=auth(d_tok), **bad)
        same(real, mine, f"upload {bad['data']['kind']}")
    same(
        await api.delete(f"/v1/applications/{a_id}/documents/doc_nope", headers=auth(a_tok)),
        await demo.delete(f"/v1/applications/{d_id}/documents/doc_nope", headers=auth(d_tok)),
        "delete unknown document",
    )


async def test_directors_portal_matches_the_api(api, demo):
    """Business journey, a director's invite, the private portal (wrong code, right code) to completion."""
    state = fixture_state("biz-director-pending")
    screens = [s for s in BUSINESS_SCREENS if s in ("loanuse", "eligibility", "product", "loandetails", "business", "directors", "financials", "businessal")]
    other = next(d for d in state["directors"] if not d["isApplicant"])
    portal_state = copy.deepcopy(fixture_state("strong"))
    portal_state.update(firstName="Michael", lastName="Chen", email=other["email"], mobile=other["mobile"], checkedConsents=[0, 1, 2, 3], flowOverride="director")

    out: dict[str, list[Any]] = {}
    for label, client in (("api", api), ("demo", demo)):
        app_id, token = await create(client, "business")
        rows: list[Any] = []
        version = None
        for screen in screens:
            r = await client.put(f"/v1/applications/{app_id}/journey", headers=auth(token), json={"screen": screen, "state": state, "stateVersion": version})
            rows.append(r)
            version = r.json().get("stateVersion", version)
        invite = await client.post(
            f"/v1/applications/{app_id}/parties",
            headers=auth(token),
            json={"partyRef": other["id"], "kind": "director", "name": other["name"], "email": other["email"], "mobile": other["mobile"]},
        )
        rows.append(invite)
        link = {"X-Party-Token": invite.json()["devPartyToken"]}
        code = invite.json()["devCode"]
        rows.append(await client.get("/v1/portal/preview", headers=link))
        rows.append(await client.get("/v1/portal", headers=link))  # 401 without the code
        rows.append(await client.post("/v1/portal/verify", headers=link, json={"code": "000000" if code != "000000" else "111111"}))
        rows.append(await client.post("/v1/portal/verify", headers=link, json={"code": "12"}))  # 422 invalid request
        resent = await client.post("/v1/portal/code", headers=link)  # "Send me a new code" (PO-3)
        rows.append(resent)
        code = resent.json()["devCode"]
        verified = await client.post("/v1/portal/verify", headers=link, json={"code": code})
        rows.append(verified)
        ph = {**link, "X-Portal-Session": verified.json()["sessionToken"]}
        rows.append(await client.get("/v1/portal", headers=ph))
        rows.append(await client.get("/v1/portal/documents", headers=ph))  # their own uploads (PO-4)
        version = None
        for screen in [s["id"] for s in flow_screens("director")]:
            r = await client.put("/v1/portal/journey", headers=ph, json={"screen": screen, "state": portal_state, "stateVersion": version})
            rows.append(r)
            version = r.json().get("stateVersion", version)
        rows.append(await client.put("/v1/portal/journey", headers=ph, json={"screen": "profile", "state": portal_state}))  # 409 completed
        rows.append(await client.get(f"/v1/applications/{app_id}", headers=auth(token)))
        rows.append(await client.post(f"/v1/applications/{app_id}/estimate", headers=auth(token), json={"state": state}))
        rows.append(await client.get("/v1/portal/preview", headers={"X-Party-Token": "not-a-real-link-token-000000"}))
        out[label] = rows
    for i, (real, mine) in enumerate(zip(out["api"], out["demo"], strict=True)):
        if real.status_code == 422 and real.json()["error"]["code"] == "invalid_request":
            assert mine.status_code == 422 and mine.json()["error"]["code"] == "invalid_request"
            assert [d["loc"] for d in real.json()["error"]["details"]] == [d["loc"] for d in mine.json()["error"]["details"]]
            continue
        same(real, mine, f"director portal step {i} {real.request.method} {real.request.url.path}")


async def test_staff_console_routes_match_the_api(api, demo):
    """The console's assessment (with what-ifs), pricing controls and quote log."""
    state = fixture_state("strong")
    for client in (api, demo):
        r = await client.put("/v1/staff/pricing-controls", headers=STAFF, json={"brokerage": 1290, "rateFlex": 0.4})
        assert r.status_code == 200, r.text
    try:
        real, mine = await both(api, demo, "GET", "/v1/staff/pricing-controls", headers=STAFF)
        same(real, mine, "pricing controls")
        body = {"state": state, "whatIf": {"bureauScore": 640, "bankConnected": True, "bankConduct": "dishonours"}}
        real, mine = await both(api, demo, "POST", "/v1/staff/assess", headers=STAFF, json=body)
        assert real.status_code == mine.status_code == 200
        a, b = comparable(real.json()), comparable(mine.json())
        assert a == b, _first_difference(a, b)
        quote = {"key": "wisr|personal", "lender": "Wisr", "predicted": 9.5, "actual": 10.1, "grade": "B"}
        for client in (api, demo):
            assert (await client.post("/v1/staff/quotes", headers=STAFF, json=quote)).status_code == 201
        real, mine = await both(api, demo, "GET", "/v1/staff/quotes", headers=STAFF)
        assert real.json()["count"] == mine.json()["count"] == 1 and real.json()["mae"] == pytest.approx(mine.json()["mae"])
        # the quote log is part of the hardened state: estimates still match
        real, mine = await both(api, demo, "POST", "/v1/estimate", json={"state": state})
        same(real, mine, "estimate after a recorded quote")
        # access: no token, a broker changing pricing, out-of-range values
        for method, url, kw in (
            ("GET", "/v1/staff/pricing-controls", {}),
            ("PUT", "/v1/staff/pricing-controls", {"headers": {"Authorization": "Bearer staff-broker"}, "json": {"brokerage": 990, "rateFlex": 0}}),
        ):
            real, mine = await both(api, demo, method, url, **kw)
            same(real, mine, f"{method} {url}")
        real, mine = await both(api, demo, "PUT", "/v1/staff/pricing-controls", headers=STAFF, json={"brokerage": 99999, "rateFlex": 0})
        assert real.status_code == mine.status_code == 422
    finally:
        for client in (api, demo):
            await client.put("/v1/staff/pricing-controls", headers=STAFF, json={"brokerage": 990, "rateFlex": 0})


async def test_errors_match_the_api(api, demo):
    """Unknown application, wrong token, stale stateVersion, missing answers, bad requests, unknown routes."""
    (a_id, a_tok), (d_id, d_tok) = await create(api, "personal"), await create(demo, "personal")
    state = fixture_state("strong")
    cases = [
        ("GET", "/v1/applications/LUM_nope", {"headers": auth(a_tok)}, {"headers": auth(d_tok)}),
        ("GET", "/v1/applications/{id}", {"headers": auth("wrong")}, {"headers": auth("wrong")}),
        ("PUT", "/v1/applications/{id}/journey", {"json": {"screen": "loanuse", "state": state, "stateVersion": 7}}, None),
        ("PUT", "/v1/applications/{id}/journey", {"json": {"screen": "profile", "state": {"loanUse": "personal"}}}, None),
        ("POST", "/v1/applications/{id}/credit-check", {}, None),
        ("POST", "/v1/applications/{id}/submit", {"json": {}}, None),
        ("GET", "/v1/applications/{id}/anika/matches", {}, None),
        ("GET", "/v1/applications/{id}/anika/nonsense", {}, None),
        ("GET", "/v1/nothing-here", {}, None),
        ("DELETE", "/v1/estimate", {}, None),
    ]
    for method, path, kw, demo_kw in cases:
        real_kw = {"headers": auth(a_tok), **kw}
        mine_kw = demo_kw if demo_kw is not None else {"headers": auth(d_tok), **kw}
        real = await api.request(method, path.replace("{id}", a_id), **real_kw)
        mine = await demo.request(method, path.replace("{id}", d_id), **mine_kw)
        same(real, mine, f"{method} {path}")
    for bad in ({"loanUse": "both"}, {"channel": "x" * 40}):
        real, mine = await both(api, demo, "POST", "/v1/applications", json=bad)
        assert real.status_code == mine.status_code == 422 and real.json()["error"]["code"] == mine.json()["error"]["code"] == "invalid_request"
        assert [d["loc"] for d in real.json()["error"]["details"]] == [d["loc"] for d in mine.json()["error"]["details"]]
    real = await api.put(f"/v1/applications/{a_id}/journey", headers=auth(a_tok), json={"state": {}})
    mine = await demo.put(f"/v1/applications/{d_id}/journey", headers=auth(d_tok), json={"state": {}})
    assert real.status_code == mine.status_code == 422 and [d["loc"] for d in real.json()["error"]["details"]] == [d["loc"] for d in mine.json()["error"]["details"]]
    # FastAPI's order: a body that isn't JSON (422), then access (401), then the body's schema (422)
    for headers, content in ((auth("wrong"), b"{not json"), (auth("wrong"), b'{"state": 1}'), ({}, b"{}")):
        real = await api.put(f"/v1/applications/{a_id}/journey", headers={**headers, "content-type": "application/json"}, content=content)
        mine = await demo.put(f"/v1/applications/{d_id}/journey", headers={**headers, "content-type": "application/json"}, content=content)
        assert (real.status_code, real.json()["error"]["code"]) == (mine.status_code, mine.json()["error"]["code"]), content


async def test_anika_explanation_is_the_llm_service_template(api, demo):
    """The demo answers Anika with the LLM service's template (the API answers 503 without the service)."""
    app_id, token = await create(demo, "personal")
    state = fixture_state("usedcar-private")
    await demo.put(f"/v1/applications/{app_id}/journey", headers=auth(token), json={"screen": "loanuse", "state": state})
    r = await demo.get(f"/v1/applications/{app_id}/anika/matches", headers=auth(token))
    assert r.status_code == 200 and r.json()["method"] == "template" and set(r.json()) == {"text", "method"}
    assert "estimates, not an offer" in r.json()["text"]


async def test_account_codes_and_bank_connection_match_the_api(api, demo):
    """Create account (send, wrong code, right code, resend too soon) and Connect your bank on both."""
    ids = {"api": await create(api, "personal"), "demo": await create(demo, "personal")}
    clients = {"api": api, "demo": demo}

    async def each(method: str, path: str, body: Any = None) -> dict[str, Any]:
        out = {}
        for label, client in clients.items():
            app_id, token = ids[label]
            kw = {"json": body} if body is not None else {}
            out[label] = await client.request(method, f"/v1/applications/{app_id}{path}", headers=auth(token), **kw)
        return out

    def same_without_codes(res: dict[str, Any], what: str) -> None:
        a, b = res["api"], res["demo"]
        assert a.status_code == b.status_code, f"{what}: {a.status_code} {a.text[:200]} · {b.status_code} {b.text[:200]}"
        strip = lambda j: {k: v for k, v in j.items() if k not in ("devCodes", "verifiedAt", "connectedAt")} if isinstance(j, dict) else j  # noqa: E731
        assert comparable(strip(a.json())) == comparable(strip(b.json())), what

    same_without_codes(await each("GET", "/account"), "GET /account")
    same_without_codes(await each("POST", "/account/codes", {"email": "x", "mobile": "0412345678"}), "bad email")
    sent = await each("POST", "/account/codes", {"email": "jane@example.com", "mobile": "0412345678"})
    same_without_codes(sent, "send codes")
    codes = {k: r.json()["devCodes"] for k, r in sent.items()}
    same_without_codes(await each("POST", "/account/codes", {"email": "jane@example.com", "mobile": "0412345678", "channels": ["mobile"]}), "resend too soon")
    for label, client in clients.items():  # a wrong mobile code on both
        c = codes[label]
        app_id, token = ids[label]
        wrong = "000000" if c["mobile"] != "000000" else "111111"
        r = await client.post(f"/v1/applications/{app_id}/account/verify", headers=auth(token), json={"emailCode": c["email"], "mobileCode": wrong})
        assert r.status_code == 401 and r.json()["error"]["details"] == {"attemptsLeft": 4, "channels": ["mobile"]}, label
        r = await client.post(f"/v1/applications/{app_id}/account/verify", headers=auth(token), json={"emailCode": c["email"], "mobileCode": c["mobile"]})
        assert r.status_code == 200 and r.json()["verified"] is True, label
    same_without_codes(await each("GET", "/account"), "verified")

    same_without_codes(await each("GET", "/bank"), "GET /bank")
    same_without_codes(await each("POST", "/bank/connect", {"institutions": ["cba"], "months": 6, "consent": False}), "no consent")
    connected = await each("POST", "/bank/connect", {"institutions": ["cba", "nab"], "months": 12, "consent": True})
    for r in connected.values():
        assert r.json()["status"] == "connected" and r.json()["provider"]["simulated"] is True
    strip_at = {k: {**r.json(), "connectedAt": None} for k, r in connected.items()}
    assert comparable(strip_at["api"]) == comparable(strip_at["demo"])
    same_without_codes(await each("DELETE", "/bank"), "disconnect")
