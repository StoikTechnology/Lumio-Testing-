"""Customer dashboard accounts: sign up from a verified application, sign in with a code, sessions."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models import Member, MemberSession
from app.db.session import sessions

from .conftest import auth

pytestmark = pytest.mark.asyncio(loop_scope="session")
EMAIL, MOBILE = "jordan@example.com", "0412345678"


async def verified_application(api, email=EMAIL, mobile=MOBILE):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    app_id, token = r.json()["applicationId"], r.json()["resumeToken"]
    codes = (await api.post(f"/v1/applications/{app_id}/account/codes", headers=auth(token),
                            json={"email": email, "mobile": mobile})).json()["devCodes"]
    r = await api.post(f"/v1/applications/{app_id}/account/verify", headers=auth(token),
                       json={"emailCode": codes["email"], "mobileCode": codes["mobile"]})
    assert r.status_code == 200, r.text
    return app_id, token


async def test_sign_up_needs_a_verified_contact(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    app_id, token = r.json()["applicationId"], r.json()["resumeToken"]
    r = await api.post(f"/v1/members/applications/{app_id}/sign-up", headers=auth(token))
    assert r.status_code == 409 and r.json()["error"]["code"] == "contact_not_verified"


async def test_sign_up_sign_in_and_sign_out(api):
    app_id, token = await verified_application(api)
    r = await api.post(f"/v1/members/applications/{app_id}/sign-up", headers=auth(token))
    assert r.status_code == 201, r.text
    session_token = r.json()["sessionToken"]
    me = await api.get("/v1/members/me", headers=auth(session_token))
    assert me.status_code == 200 and me.json()["email"] == EMAIL
    assert [a["applicationId"] for a in me.json()["applications"]] == [app_id]
    j = await api.get(f"/v1/members/me/applications/{app_id}/journey", headers=auth(session_token))
    assert j.status_code == 200 and j.json()["application"]["applicationId"] == app_id

    # stored: no contact detail in the clear, only the session token's hash
    async with sessions()() as s:
        m = (await s.execute(select(Member))).scalars().all()
        row = next(x for x in m if x.id == r.json()["memberId"])
        assert EMAIL not in row.contact_sealed and EMAIL not in (row.email_hash or "")
        ms = (await s.execute(select(MemberSession).where(MemberSession.member_id == row.id))).scalars().all()
        assert all(session_token not in x.token_hash for x in ms)

    # a second application by the same person links to the same account
    app2, token2 = await verified_application(api)
    r2 = await api.post(f"/v1/members/applications/{app2}/sign-up", headers=auth(token2))
    assert r2.json()["memberId"] == r.json()["memberId"]

    # sign in later with a code to the mobile
    sent = await api.post("/v1/members/sign-in/code", json={"destination": "+61412345678"})
    assert sent.status_code == 202 and sent.json()["to"].endswith("678")
    code = sent.json()["devCode"]
    bad = await api.post("/v1/members/sign-in/verify", json={"destination": MOBILE, "code": "000000" if code != "000000" else "111111"})
    assert bad.status_code == 401
    ok = await api.post("/v1/members/sign-in/verify", json={"destination": MOBILE, "code": code})
    assert ok.status_code == 200, ok.text
    tok = ok.json()["sessionToken"]
    me = (await api.get("/v1/members/me", headers=auth(tok))).json()
    assert {a["applicationId"] for a in me["applications"]} == {app_id, app2}
    # the code is single use
    assert (await api.post("/v1/members/sign-in/verify", json={"destination": MOBILE, "code": code})).status_code == 401

    assert (await api.post("/v1/members/sign-out", headers=auth(tok))).status_code == 204
    assert (await api.get("/v1/members/me", headers=auth(tok))).status_code == 401


async def test_unknown_accounts_get_the_same_answer(api):
    r = await api.post("/v1/members/sign-in/code", json={"destination": "nobody@example.com"})
    assert r.status_code == 202 and r.json()["sent"] is True and "devCode" not in r.json()


async def test_code_attempt_limit(api):
    app_id, token = await verified_application(api, email="limit@example.com", mobile="0412000111")
    await api.post(f"/v1/members/applications/{app_id}/sign-up", headers=auth(token))
    code = (await api.post("/v1/members/sign-in/code", json={"destination": "limit@example.com"})).json()["devCode"]
    wrong = "123456" if code != "123456" else "654321"
    for _ in range(5):
        assert (await api.post("/v1/members/sign-in/verify", json={"destination": "limit@example.com", "code": wrong})).status_code == 401
    r = await api.post("/v1/members/sign-in/verify", json={"destination": "limit@example.com", "code": code})
    assert r.status_code == 429


async def test_another_members_application_is_hidden(api):
    app_a, tok_a = await verified_application(api, email="a@example.com", mobile="0412000222")
    app_b, tok_b = await verified_application(api, email="b@example.com", mobile="0412000333")
    sa = (await api.post(f"/v1/members/applications/{app_a}/sign-up", headers=auth(tok_a))).json()["sessionToken"]
    await api.post(f"/v1/members/applications/{app_b}/sign-up", headers=auth(tok_b))
    assert (await api.get(f"/v1/members/me/applications/{app_b}/journey", headers=auth(sa))).status_code == 404
    # an application's resume token isn't a member session
    assert (await api.get("/v1/members/me", headers=auth(tok_a))).status_code == 401


async def test_guesses_are_counted_per_account_not_per_address(api):
    import asyncio

    app_id, token = await verified_application(api, "guess@example.com", "0412999888")
    assert (await api.post(f"/v1/members/applications/{app_id}/sign-up", headers=auth(token))).status_code == 201
    sent = await api.post("/v1/members/sign-in/code", json={"destination": "guess@example.com"})
    code = sent.json()["devCode"]
    wrong = "000000" if code != "000000" else "111111"
    # ten wrong guesses at once: only five are ever compared, the rest are refused
    rs = await asyncio.gather(*[api.post("/v1/members/sign-in/verify", json={"destination": "guess@example.com", "code": wrong})
                                for _ in range(10)])
    assert sorted(r.status_code for r in rs) == [401] * 5 + [429] * 5
    # and the real code no longer works: it was removed at the lock out
    r = await api.post("/v1/members/sign-in/verify", json={"destination": "guess@example.com", "code": code})
    assert r.status_code == 429
