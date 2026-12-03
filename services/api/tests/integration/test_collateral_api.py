"""Digital currency security through the API: sealed record, owner-only access, staff checks, live adapters."""

from __future__ import annotations

import hashlib
import hmac
import json
import urllib.parse

import httpx
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import ApiError
from app.db.models import Application
from app.db.session import sessions
from app.services import collateral as store
from app.services import collateral_rules as rules

from .conftest import STAFF, auth

pytestmark = pytest.mark.asyncio(loop_scope="session")
BTC = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"
LOAN = {"loanType": "personal", "loanAmount": 60000}


async def start(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    return r.json()["applicationId"], r.json()["resumeToken"]


async def test_wallet_pledge_and_sealed_record(api):
    app_id, token = await start(api)
    r = await api.post(f"/v1/applications/{app_id}/collateral/connections", json={"provider": "wallet", "address": BTC, **LOAN},
                       headers=auth(token))
    assert r.status_code == 200, r.text
    view = r.json()
    conn = view["connections"][0]
    assert conn["provider"] == "wallet" and conn["holdings"]
    holding = conn["holdings"][0]
    r = await api.put(f"/v1/applications/{app_id}/collateral/pledge",
                      json={"pledges": [{"holdingId": holding["id"], "quantity": holding["quantity"]}], "declarationAccepted": True, **LOAN},
                      headers=auth(token))
    assert r.status_code == 200, r.text
    # the record is sealed at rest: no address or quantity in the clear
    async with sessions()() as s:
        app = (await s.execute(select(Application).where(Application.id == app_id))).scalar_one()
        assert app.collateral_sealed.startswith("v2.") and BTC not in app.collateral_sealed
    # another application's token can't read it
    other_id, other_token = await start(api)
    assert (await api.get(f"/v1/applications/{app_id}/collateral", headers=auth(other_token))).status_code == 401
    # remove the connection: its pledge goes too
    r = await api.delete(f"/v1/applications/{app_id}/collateral/connections/{conn['id']}", headers=auth(token))
    assert r.status_code == 200 and r.json()["connections"] == []


async def test_keys_are_never_stored(api):
    app_id, token = await start(api)
    secret = "SuperSecretValue12345"
    r = await api.post(f"/v1/applications/{app_id}/collateral/connections",
                       json={"provider": "kraken", "apiKey": "readonlykey1234", "apiSecret": secret, **LOAN}, headers=auth(token))
    assert r.status_code == 200, r.text
    assert secret not in r.text
    async with sessions()() as s:
        app = await s.get(Application, app_id)
        assert secret not in json.dumps(store.load(app))


async def test_trading_key_is_refused(api):
    app_id, token = await start(api)
    r = await api.post(f"/v1/applications/{app_id}/collateral/connections",
                       json={"provider": "binance", "apiKey": "trade-enabled-key", "apiSecret": "x" * 20, **LOAN}, headers=auth(token))
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_read_only"


async def test_staff_checks_a_statement(api, monkeypatch):
    app_id, token = await start(api)
    pdf = b"%PDF-1.7\n statement"
    up = await api.post(f"/v1/applications/{app_id}/documents", data={"kind": "crypto_statement"},
                        files={"file": ("statement.pdf", pdf, "application/pdf")}, headers=auth(token))
    assert up.status_code == 201, up.text
    r = await api.post(f"/v1/applications/{app_id}/collateral/connections",
                       json={"provider": "revolut", "documentId": up.json()["documentId"], **LOAN}, headers=auth(token))
    assert r.status_code == 200, r.text
    conn = r.json()["connections"][0]
    assert conn["status"] == "in_review"
    path = f"/v1/staff/applications/{app_id}/collateral/connections/{conn['id']}/verify"
    body = {"holdings": [{"asset": "BTC", "quantity": 0.5}], "inApplicantName": True}
    assert (await api.post(path, json=body)).status_code == 401  # staff only
    r = await api.post(path, json=body, headers=STAFF)
    assert r.status_code == 200, r.text
    assert r.json()["connections"][0]["status"] == "connected"


# ── live adapters (no network: a mock transport answers) ────────────────────────
def _transport(routes):
    def handler(request: httpx.Request) -> httpx.Response:
        for prefix, reply in routes.items():
            if str(request.url).startswith(prefix):
                return reply(request) if callable(reply) else httpx.Response(200, json=reply)
        return httpx.Response(404)

    return httpx.MockTransport(handler)


@pytest.fixture
def live(monkeypatch):
    monkeypatch.setattr(get_settings(), "collateral_provider", "live")
    return get_settings()


async def test_live_prices_from_kraken(live):
    t = _transport({"https://api.kraken.com/0/public/Ticker": {"error": [], "result": {
        "XXBTZAUD": {"c": ["152000.10", "0.01"]}, "XETHZAUD": {"c": ["5200.5", "1"]}}}})
    assert await store.prices(transport=t) == {"BTC": 152000.10, "ETH": 5200.5}
    broken = _transport({"https://api.kraken.com": {"error": ["EService:Unavailable"], "result": {}}})
    with pytest.raises(ApiError) as e:
        await store.prices(transport=broken)
    assert e.value.status == 503


async def test_live_bitcoin_wallet(live):
    t = _transport({"https://blockstream.info/api/address/": {"chain_stats": {"funded_txo_sum": 150_000_000, "spent_txo_sum": 25_000_000}}})
    out = await store.read(rules.provider("wallet"), {"address": BTC, "network": "bitcoin"}, {}, transport=t)
    assert out["holdings"] == [{"asset": "BTC", "quantity": 1.25}]


async def test_live_binance_checks_restrictions_and_signs(live):
    seen = []

    def restrictions(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(200, json={"enableReading": True, "enableWithdrawals": False, "enableSpotAndMarginTrading": False})

    t = _transport({"https://api.binance.com/sapi/v1/account/apiRestrictions": restrictions,
                    "https://api.binance.com/api/v3/account": {"balances": [{"asset": "BTC", "free": "0.4", "locked": "0.1"},
                                                                           {"asset": "DOGE", "free": "100", "locked": "0"}]}})
    fields = {"apiKey": "k" * 16, "apiSecret": "s" * 32}
    out = await store.read(rules.provider("binance"), fields, {}, transport=t)
    assert out["holdings"] == [{"asset": "BTC", "quantity": 0.5}]
    req = seen[0]
    assert req.headers["X-MBX-APIKEY"] == "k" * 16
    query = req.url.query.decode()
    unsigned, sig = query.rsplit("&signature=", 1)
    assert hmac.compare_digest(sig, hmac.new(b"s" * 32, unsigned.encode(), hashlib.sha256).hexdigest())
    assert "timestamp" in urllib.parse.parse_qs(unsigned)

    trading = _transport({"https://api.binance.com/sapi/v1/account/apiRestrictions": {"enableReading": True, "enableWithdrawals": True}})
    with pytest.raises(ApiError) as e:
        await store.read(rules.provider("binance"), fields, {}, transport=trading)
    assert e.value.code == "not_read_only"


async def test_live_hides_providers_without_adapters(api, live):
    app_id, token = await start(api)
    r = await api.get(f"/v1/applications/{app_id}/collateral", headers=auth(token))
    assert {p["id"] for p in r.json()["providers"]} <= {"wallet", "binance", "revolut", "cmc"}
    r = await api.post(f"/v1/applications/{app_id}/collateral/connections",
                       json={"provider": "kraken", "apiKey": "readonlykey1234", "apiSecret": "x" * 20, **LOAN}, headers=auth(token))
    assert r.status_code == 422 and r.json()["error"]["code"] == "provider_unavailable"
