"""Create account (email and mobile verification codes) and Connect your bank (provider adapter)."""

import pytest

from app.core import cache
from app.services import account_rules

from .conftest import STAFF, auth, fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")


async def start(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    return r.json()["applicationId"], r.json()["resumeToken"]


async def send(api, app_id, token, **kw):
    body = {"email": "Jane@Example.com", "mobile": "0412 345 678", **kw}
    return await api.post(f"/v1/applications/{app_id}/account/codes", headers=auth(token), json=body)


async def test_codes_are_sent_hashed_and_verified(api):
    app_id, token = await start(api)
    assert (await api.get(f"/v1/applications/{app_id}/account", headers=auth(token))).json()["verified"] is False
    r = await send(api, app_id, token)
    assert r.status_code == 202, r.text
    out = r.json()
    codes = out["devCodes"]  # development answers carry the codes (never in production)
    assert {s["channel"] for s in out["sent"]} == {"email", "mobile"}
    assert out["sent"][0]["sentTo"] == "j•••@example.com" and out["sent"][1]["sentTo"] == "04•• ••• 678"
    raw = await cache.redis().get(f"acct:{app_id}")
    assert raw and codes["email"].encode() not in raw and codes["mobile"].encode() not in raw, "codes are stored hashed"
    assert 0 < await cache.redis().ttl(f"acct:{app_id}") <= account_rules.RECORD_TTL_S

    bad = await api.post(
        f"/v1/applications/{app_id}/account/verify",
        headers=auth(token),
        json={"emailCode": codes["email"], "mobileCode": "000000" if codes["mobile"] != "000000" else "111111"},
    )
    assert bad.status_code == 401 and bad.json()["error"]["details"] == {"attemptsLeft": 4, "channels": ["mobile"]}
    assert "‐" not in bad.json()["error"]["message"] and "-" not in bad.json()["error"]["message"]

    ok = await api.post(
        f"/v1/applications/{app_id}/account/verify", headers=auth(token), json={"emailCode": codes["email"], "mobileCode": codes["mobile"]}
    )
    assert ok.status_code == 200 and ok.json()["verified"] is True and ok.json()["mobile"] == "04•• ••• 678"
    assert (await api.get(f"/v1/applications/{app_id}/account", headers=auth(token))).json()["verified"] is True
    assert not await cache.redis().get(f"acct:{app_id}"), "used codes are forgotten"
    again = await api.post(
        f"/v1/applications/{app_id}/account/verify", headers=auth(token), json={"emailCode": codes["email"], "mobileCode": codes["mobile"]}
    )
    assert again.status_code == 410, "a code works once"


async def test_attempt_limit_and_send_limits(api):
    app_id, token = await start(api)
    codes = (await send(api, app_id, token)).json()["devCodes"]
    wrong = {"emailCode": "123456" if codes["email"] != "123456" else "654321", "mobileCode": codes["mobile"]}
    for left in (4, 3, 2, 1, 0):
        r = await api.post(f"/v1/applications/{app_id}/account/verify", headers=auth(token), json=wrong)
        assert r.status_code == 401 and r.json()["error"]["details"]["attemptsLeft"] == left
    right = {"emailCode": codes["email"], "mobileCode": codes["mobile"]}
    r = await api.post(f"/v1/applications/{app_id}/account/verify", headers=auth(token), json=right)
    assert r.status_code == 423, "locked after 5 wrong attempts, even with the right codes"

    # Resending straight away is refused (30 s), with Retry-After.
    r = await send(api, app_id, token, channels=["email"])
    assert r.status_code == 429 and r.json()["error"]["code"] == "resend_too_soon" and int(r.headers["Retry-After"]) > 0
    # A new destination can be sent at once; after 5 sends an hour the channel stops.
    for n in range(4):
        assert (await send(api, app_id, token, email=f"jane{n}@example.com", channels=["email"])).status_code == 202
    r = await send(api, app_id, token, email="jane9@example.com", channels=["email"])
    assert r.status_code == 429 and r.json()["error"]["code"] == "too_many_codes"


async def test_new_codes_reset_attempts_and_bad_contact_is_refused(api):
    app_id, token = await start(api)
    r = await send(api, app_id, token, mobile="0712345678")
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_mobile"
    r = await send(api, app_id, token, email="not an email")
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_email"
    assert (
        await api.post(f"/v1/applications/{app_id}/account/verify", headers=auth(token), json={"emailCode": "1", "mobileCode": "2"})
    ).status_code == 422
    other, other_token = await start(api)
    assert (await send(api, app_id, other_token)).status_code == 401, "another application's token can't send codes"
    assert other


async def test_production_never_returns_codes(api, monkeypatch):
    from app.core.config import get_settings
    from app.services import notify

    app_id, token = await start(api)
    monkeypatch.setattr(get_settings(), "environment", "production")
    r = await send(api, app_id, token)
    assert r.status_code == 503 and r.json()["error"]["code"] == "codes_unavailable", "no provider configured → nothing sent"

    sent = []

    class Fake(notify.Notifier):
        async def email(self, *, to, subject, body):
            sent.append(("email", to, body))
            return "ok"

        async def sms(self, *, to, body):
            sent.append(("sms", to, body))
            return "ok"

    monkeypatch.setattr(notify, "notifier", lambda: Fake())
    r = await send(api, app_id, token)
    assert r.status_code == 202 and "devCodes" not in r.json()
    assert [s[:2] for s in sent] == [("email", "jane@example.com"), ("sms", "+61412345678")]
    assert all("verification code is" in s[2] and "-" not in s[2] for s in sent)


async def test_bank_connection_is_set_by_the_provider_only(api):
    app_id, token = await start(api)
    r = await api.get(f"/v1/applications/{app_id}/bank", headers=auth(token))
    assert r.status_code == 200 and r.json()["status"] == "not_connected" and r.json()["provider"]["simulated"] is True
    assert r.json()["available"]

    # The customer's own claim changes nothing.
    s = fixture_state("strong")
    s.update(bankConnected=True, bankConduct="clean")
    await api.put(f"/v1/applications/{app_id}/journey", headers=auth(token), json={"screen": "loanuse", "state": s})
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    assert detail["bank"]["connected"] is False

    r = await api.post(
        f"/v1/applications/{app_id}/bank/connect", headers=auth(token), json={"institutions": ["cba"], "months": 6, "consent": False}
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "consent_required"
    r = await api.post(
        f"/v1/applications/{app_id}/bank/connect", headers=auth(token), json={"institutions": ["nope"], "months": 6, "consent": True}
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "institution_required"
    r = await api.post(
        f"/v1/applications/{app_id}/bank/connect", headers=auth(token), json={"institutions": ["cba", "anz"], "months": 6, "consent": True}
    )
    assert r.status_code == 200, r.text
    v = r.json()
    assert v["status"] == "connected" and [i["id"] for i in v["institutions"]] == ["cba", "anz"] and v["months"] == 6
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    assert detail["bank"] == {"connected": True, "conduct": "clean"}
    assert detail["assessment"]["profile"]["bank"]["connected"] is True

    r = await api.delete(f"/v1/applications/{app_id}/bank", headers=auth(token))
    assert r.status_code == 200 and r.json()["status"] == "not_connected"
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    assert detail["bank"] == {"connected": False, "conduct": None}
    assert sorted(e["action"] for e in detail["audit"] if e["action"].startswith("bank.")) == [
        "bank.connected",
        "bank.consented",
        "bank.disconnected",
    ]


async def test_simulated_bank_provider_is_refused_in_production(api, monkeypatch):
    from app.core.config import get_settings

    app_id, token = await start(api)
    monkeypatch.setattr(get_settings(), "environment", "production")
    r = await api.post(
        f"/v1/applications/{app_id}/bank/connect", headers=auth(token), json={"institutions": ["cba"], "months": 6, "consent": True}
    )
    assert r.status_code == 503 and r.json()["error"]["code"] == "bank_provider_simulated"
