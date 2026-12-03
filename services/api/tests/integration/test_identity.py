"""OrigoID identity checks: starting checks, the signed webhook, replay protection, the approval gate."""

from __future__ import annotations

import hashlib
import hmac
import json
import time

import httpx
import pytest

from app.core.config import get_settings
from app.core.errors import ApiError
from app.services import identity

from .conftest import auth

pytestmark = pytest.mark.asyncio(loop_scope="session")
SECRET = "w" * 40


def signed(body: bytes, secret: str = SECRET, t: int | None = None) -> str:
    t = int(time.time()) if t is None else t
    return f"t={t},v1=" + hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()


async def start_app(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    return r.json()["applicationId"], r.json()["resumeToken"]


def test_signature_checks():
    body = b'{"id":"evt_1"}'
    identity.verify_signature(signed(body), body, SECRET)
    for header in (None, "", "t=1,v1=00", signed(body, "other" * 10), signed(body, t=int(time.time()) - 3600), signed(b"changed")):
        with pytest.raises(ApiError):
            identity.verify_signature(header, body, SECRET)
    # two signatures during a secret rotation: either may match
    good = signed(body)
    identity.verify_signature(good.replace("v1=", "v1=deadbeef,v1="), body, SECRET)


async def test_origoid_flow_with_webhook(api, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "identity_provider", "origoid")
    monkeypatch.setattr(s, "origoid_api_url", "https://api.origoid.test")
    monkeypatch.setattr(s, "origoid_api_key", "key_live_x")
    monkeypatch.setattr(s, "origoid_webhook_secret", SECRET)
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(201, json={"id": "ver_123", "url": "https://verify.origoid.test/v/abc", "status": "pending"})

    real = httpx.AsyncClient

    def client(*a, **kw):
        kw["transport"] = httpx.MockTransport(handler)
        return real(*a, **kw)

    monkeypatch.setattr(identity.httpx, "AsyncClient", client)
    app_id, token = await start_app(api)
    r = await api.post(f"/v1/applications/{app_id}/identity/applicant/start", headers=auth(token))
    assert r.status_code == 200, r.text
    person = r.json()["people"][0]
    assert person["status"] == "pending" and person["url"] == "https://verify.origoid.test/v/abc"
    assert calls[0].headers["Authorization"] == "Bearer key_live_x" and calls[0].headers["Idempotency-Key"] == f"{app_id}:applicant"

    event = {"id": "evt_1", "type": "verification.completed",
             "data": {"id": "ver_123", "reference": f"{app_id}:applicant", "status": "pass",
                      "checks": [{"name": "document", "result": "pass"}, {"name": "watchlist", "result": "pass"}]}}
    body = json.dumps(event).encode()
    # unsigned or badly signed: refused
    assert (await api.post("/v1/webhooks/origoid", content=body)).status_code == 401
    assert (await api.post("/v1/webhooks/origoid", content=body, headers={"OrigoID-Signature": signed(body, "x" * 40)})).status_code == 401
    ok = await api.post("/v1/webhooks/origoid", content=body, headers={"OrigoID-Signature": signed(body)})
    assert ok.status_code == 204
    view = (await api.get(f"/v1/applications/{app_id}/identity", headers=auth(token))).json()
    assert view["status"] == "verified" and view["people"][0]["url"] is None

    # replay of the same event: accepted, nothing changes; a forged result for an unknown id: refused
    assert (await api.post("/v1/webhooks/origoid", content=body, headers={"OrigoID-Signature": signed(body)})).status_code == 204
    forged = json.dumps({**event, "id": "evt_2", "data": {**event["data"], "id": "ver_other", "status": "fail"}}).encode()
    assert (await api.post("/v1/webhooks/origoid", content=forged, headers={"OrigoID-Signature": signed(forged)})).status_code == 404
    # an event that failed isn't marked as handled, so OrigoID's retry is applied rather than dropped
    from app.core import cache

    assert await cache.exists("origoid-event:evt_1") and not await cache.exists("origoid-event:evt_2")


async def test_simulate_is_off_with_origoid(api, monkeypatch):
    monkeypatch.setattr(get_settings(), "identity_provider", "origoid")
    app_id, token = await start_app(api)
    r = await api.post(f"/v1/applications/{app_id}/identity/simulate", headers=auth(token), json={"personId": "applicant"})
    assert r.status_code == 404


async def test_webhook_is_off_without_origoid(api):
    assert (await api.post("/v1/webhooks/origoid", content=b"{}")).status_code == 404
