"""End to end: customer journey → API → Postgres/Redis (the record) → Aion staff workspace."""

import copy

import pytest

from app.engine.reference import flow_screens

from .conftest import STAFF, auth, fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")

CONSUMER_SCREENS = [s["id"] for s in flow_screens("consumer") if s["index"] <= next(x["index"] for x in flow_screens("consumer") if x["id"] == "lenders")]  # loanuse … lenders


async def start(api, loan_use="personal"):
    r = await api.post("/v1/applications", json={"loanUse": loan_use, "product": "personal"})
    assert r.status_code == 201, r.text
    return r.json()["applicationId"], r.json()["resumeToken"]


async def walk(api, app_id, token, state, screens):
    version, last = None, None
    for screen in screens:
        if screen == "lenders" and last and last["assessment"]["cards"]:
            state = {**state, "selectedLender": last["assessment"]["cards"][0]["id"]}  # the customer picks a match
        r = await api.put(
            f"/v1/applications/{app_id}/journey", headers=auth(token), json={"screen": screen, "state": state, "stateVersion": version}
        )
        assert r.status_code == 200, f"{screen}: {r.text}"
        last = r.json()
        version = last["stateVersion"]
    return last


async def test_consumer_journey_is_saved_and_reaches_the_credit_queue(api, fake_llm):
    app_id, token = await start(api)
    state = fixture_state("strong")

    # payslips are uploaded to the API and extracted server-side (Anika LLM service)
    for i in range(2):
        r = await api.post(
            f"/v1/applications/{app_id}/documents",
            headers=auth(token),
            data={"kind": "payslips"},
            files={"file": (f"payslip-{i}.pdf", b"%PDF-1.4 test", "application/pdf")},
        )
        assert r.status_code == 201, r.text
        assert r.json()["extraction"]["status"] == "extracted"

    out = await walk(api, app_id, token, state, CONSUMER_SCREENS)
    a = out["assessment"]
    assert a["engine"] == "python"
    assert a["recommendation"]["status"] == "conditional"
    assert len(a["cards"]) >= 1 and a["live"]["lenders"]
    for internal in ("results", "eligible", "declined", "best", "pricing", "ledger", "scenario", "assumptions", "log"):
        assert internal not in a, f"customer view must not expose internal engine detail ({internal})"
    assert not {"bureau", "bank", "documents"} & set(a["profile"]), "never the credit score or bank conduct"

    status = (await api.get(f"/v1/applications/{app_id}", headers=auth(token))).json()
    assert status["credit"]["scoreBand"], "credit check runs after consent"
    keys = set(status["sections"])
    for k in (
        "application",
        "loan",
        "applicant.personal",
        "applicant.employment",
        "household",
        "applicant.income",
        "applicant.assets",
        "applicant.liabilities",
        "applicant.expenses",
        "consents",
        "creditFile",
        "assessment",
    ):
        assert k in keys, k

    assert all(s["status"] == "saved" for s in status["sections"].values()), status["sections"]
    assert "aion" not in status and "outbox" not in status

    # the staff workspace reads the same record
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    secs = {s["key"]: s for s in detail["sections"]}
    assert secs["applicant.personal"]["data"]["firstName"] == "Jane"
    assert secs["applicant.income"]["data"]["verification"]["status"] in ("verified", "variance")
    assert len(detail["documents"]) == 2 and detail["credit"]
    assert detail["workflow"]["stage"] is None, "drafts are not in the credit queue"

    # submit → decision of record → credit queue
    selected = a["cards"][0]["id"]
    r = await api.post(f"/v1/applications/{app_id}/submit", headers=auth(token), json={"selectedLenderId": selected})
    assert r.status_code == 202, r.text
    assert r.json()["status"] == "submitted"
    record_id = r.json()["decisionRecord"]
    status = (await api.get(f"/v1/applications/{app_id}", headers=auth(token))).json()
    assert status["status"] == "submitted" and status["submittedAt"]
    assert "stage" not in status, "the credit queue is internal"
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    assert detail["workflow"]["stage"] == "new" and detail["workflow"]["stageChangedAt"]
    sub = next(e for e in detail["audit"] if e["action"] == "application.submitted")
    assert sub["ref"] == str(record_id) and sub["result"] == selected and sub["detail"]["stage"] == "new"

    rec = (await api.get(f"/v1/staff/decisions/{record_id}", headers=STAFF)).json()
    assert rec["kind"] == "submit" and rec["result"]["best"]["lender"]["id"]

    # locked after submission
    r = await api.put(f"/v1/applications/{app_id}/journey", headers=auth(token), json={"screen": "profile", "state": state})
    assert r.status_code == 409


async def test_sections_only_version_when_data_changes(api):
    app_id, token = await start(api)
    state = fixture_state("strong")
    out1 = await walk(api, app_id, token, state, ["loanuse", "eligibility", "product", "loandetails", "profile"])
    personal = next(s for s in out1["sections"] if s["key"] == "applicant.personal")
    out2 = await walk(api, app_id, token, state, ["profile"])
    again = next(s for s in out2["sections"] if s["key"] == "applicant.personal")
    assert again["version"] == personal["version"] and again["changed"] is False

    changed = copy.deepcopy(state)
    changed["email"] = "jane.new@example.com"
    out3 = await walk(api, app_id, token, changed, ["profile"])
    bumped = next(s for s in out3["sections"] if s["key"] == "applicant.personal")
    assert bumped["version"] == personal["version"] + 1 and bumped["changed"] is True


async def test_resume_on_another_device(api):
    app_id, token = await start(api)
    state = fixture_state("strong")
    await walk(api, app_id, token, state, ["loanuse", "eligibility"])
    r = await api.get(f"/v1/applications/{app_id}/journey", headers=auth(token))
    assert r.status_code == 200
    assert r.json()["state"]["firstName"] == "Jane" and r.json()["currentScreen"] == "eligibility"


async def test_business_directors_complete_private_profiles(api):
    app_id, token = await start(api, "business")
    state = fixture_state("biz-director-pending")
    # Answers the journey has asked for since this fixture was frozen (loan details for a business vehicle).
    state.update(
        financeStructure="chattel_mortgage", equipmentClass="primary", directorPropertyOwner=True,
        vehicle={"year": 2025, "make": "Toyota", "model": "HiLux", "badge": "SR5"},
        dealer={"name": "Brisbane Toyota", "salesperson": "Sam Lee", "phone": "0412345678", "email": "sam@example.com"},
    )
    biz_screens = [
        s["id"]
        for s in flow_screens("business")
        if s["id"] in ("loanuse", "eligibility", "product", "loandetails", "business", "directors", "financials", "businessal")
    ]
    await walk(api, app_id, token, state, biz_screens)

    other = next(d for d in state["directors"] if not d["isApplicant"])
    r = await api.post(
        f"/v1/applications/{app_id}/parties",
        headers=auth(token),
        json={"partyRef": other["id"], "kind": "director", "name": other["name"], "email": other["email"], "mobile": other["mobile"]},
    )
    assert r.status_code == 201, r.text
    party_token, code = r.json()["devPartyToken"], r.json()["devCode"]
    link = {"X-Party-Token": party_token}

    # the link alone shows only a greeting — the SMS code is the second factor
    pre = (await api.get("/v1/portal/preview", headers=link)).json()
    assert pre == {
        "kind": "director",
        "firstName": "Michael",
        "businessName": "HARBOURLINE LOGISTICS PTY LTD",
        "mobileHint": "•••• ••• 789",
        "status": "invited",
        "attemptsLeft": 5,
    }
    assert (await api.get("/v1/portal", headers=link)).status_code == 401
    wrong = "000000" if code != "000000" else "111111"
    bad = await api.post("/v1/portal/verify", headers=link, json={"code": wrong})
    assert bad.status_code == 401 and bad.json()["error"]["details"]["attemptsLeft"] == 4
    # "Send me a new code" (PO-3): a fresh code by SMS; failed attempts carry over, and the old code stops working
    resent = await api.post("/v1/portal/code", headers=link)
    assert resent.status_code == 202, resent.text
    assert resent.json()["attemptsLeft"] == 4 and resent.json()["mobileHint"] == "•••• ••• 789"
    old_code, code = code, resent.json()["devCode"]
    if old_code != code:
        assert (await api.post("/v1/portal/verify", headers=link, json={"code": old_code})).status_code == 401
    sess = (await api.post("/v1/portal/verify", headers=link, json={"code": code})).json()["sessionToken"]
    ph = {**link, "X-Portal-Session": sess}

    ctx = (await api.get("/v1/portal", headers=ph)).json()
    assert ctx["kind"] == "director" and ctx["businessName"] == "HARBOURLINE LOGISTICS PTY LTD" and ctx["status"] == "opened"
    # the invite's contact details pre-fill their profile (PO-1)
    assert ctx["email"] == other["email"] and ctx["mobile"] == other["mobile"]

    # their own documents (PO-4): uploaded and listed in the portal, never in the main applicant's list
    up = await api.post("/v1/portal/documents", headers=ph, data={"kind": "driver_front"}, files={"file": ("licence.png", b"\x89PNG\r\n\x1a\n fake", "image/png")})
    assert up.status_code == 201, up.text
    mine = (await api.get("/v1/portal/documents", headers=ph)).json()
    assert [d["kind"] for d in mine] == ["driver_front"]
    assert all(d["kind"] != "driver_front" for d in (await api.get(f"/v1/applications/{app_id}/documents", headers=auth(token))).json())

    # the director fills in their own profile (consumer-style), privately
    d_state = copy.deepcopy(fixture_state("strong"))
    d_state.update(
        firstName="Michael",
        lastName="Chen",
        email=other["email"],
        mobile=other["mobile"],
        checkedConsents=[0, 1, 2, 3, 4, 5],
        flowOverride="director",
    )
    portal = [s["id"] for s in flow_screens("director")]
    version = None
    for screen in portal:
        r = await api.put("/v1/portal/journey", headers=ph, json={"screen": screen, "state": d_state, "stateVersion": version})
        assert r.status_code == 200, f"{screen}: {r.text}"
        version = r.json()["stateVersion"]
    assert r.json()["status"] == "completed"

    status = (await api.get(f"/v1/applications/{app_id}", headers=auth(token))).json()
    assert {"ref": other["id"], "kind": "director", "status": "completed", "progress": 100} in status["parties"]
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    directors = next(s for s in detail["sections"] if s["key"] == "directors")["data"]
    row = next(p for p in directors["parties"] if p["name"] == "Michael Chen")
    assert row["profileStatus"] == "completed"
    # the main applicant never receives the director's personal details
    assert "Chen" not in str(status)

    # the director's own sections are kept as the record for the credit team
    party = next(p for p in detail["parties"] if p["ref"] == other["id"])
    assert party["status"] == "completed" and party["completedAt"]
    assert {s["key"] for s in party["sections"]} >= {"applicant.personal", "applicant.income", "consents"}
    assert next(s for s in party["sections"] if s["key"] == "applicant.personal")["data"]["lastName"] == "Chen"

    # a completed link can't be reused
    r = await api.put("/v1/portal/journey", headers=ph, json={"screen": "profile", "state": d_state})
    assert r.status_code == 409
