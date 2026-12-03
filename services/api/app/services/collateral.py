"""Digital currency security: where the record lives and where holdings and prices come from.

The record (connections, pledges, declaration) is sealed in applications.collateral_sealed. Rules,
name matching and the customer view are in collateral_rules.py (shared with the in-browser demo);
the LVR policy is in app/engine/collateral.py.

Providers (COLLATERAL_PROVIDER):
  simulated  sample holdings at the demo prices; nothing is contacted (development, test, demo, staging).
  live       read only access to real accounts, priced from Kraken's public AUD markets:
             wallet   Bitcoin (Esplora: COLLATERAL_ESPLORA_URL) and Ether (Etherscan: ETHERSCAN_API_KEY)
             binance  the API key's restrictions are checked: any trading, transfer or withdrawal
                      permission refuses the key
             revolut, cmc  statements, checked by staff
             The other exchanges (Kraken, CoinSpot, Swyftx, moomoo) are listed in the reference data but
             stay switched off live until their adapters are tested with real read only keys
             (COLLATERAL_LIVE_PROVIDERS).
Keys and secrets the customer types are used for one read and never stored or logged (only a hint).
"""

from __future__ import annotations

import hashlib
import hmac
import time
import urllib.parse
from decimal import Decimal
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import open_sealed, seal
from app.db.models import Application
from app.services import collateral_rules as rules

SATS = Decimal(100_000_000)
WEI = Decimal(10**18)
TIMEOUT = httpx.Timeout(8.0, connect=4.0)


def load(app: Application) -> dict[str, Any]:
    if not app.collateral_sealed:
        return {"connections": [], "pledges": {}, "declaration": None}
    return open_sealed(app.collateral_sealed, aad=app.id)


def save(app: Application, record: dict[str, Any]) -> None:
    app.collateral_sealed = seal(record, aad=app.id)


def simulated() -> bool:
    return get_settings().collateral_provider == "simulated"


def live_providers() -> set[str]:
    return {p.strip() for p in get_settings().collateral_live_providers.split(",") if p.strip()}


def check_available(p: dict[str, Any]) -> None:
    if not simulated() and p["id"] not in live_providers():
        raise ApiError(422, "provider_unavailable", f"We can't connect {p['name']} yet. Choose another account, or upload a statement instead.",
                       {"field": "provider"})


# ── prices ───────────────────────────────────────────────────────────────────
KRAKEN_PAIRS = {"BTC": ("XXBTZAUD", "XBTAUD"), "ETH": ("XETHZAUD", "ETHAUD")}  # Kraken answers with its own pair names


async def prices(transport: httpx.AsyncBaseTransport | None = None) -> dict[str, float]:
    """AUD prices. Live: the last trade on Kraken's public markets (no key needed)."""
    if simulated():
        return rules.demo_prices()
    unavailable = ApiError(503, "prices_unavailable", "We can't get today's prices right now. Try again in a few minutes.")
    url = "https://api.kraken.com/0/public/Ticker?pair=XBTAUD,ETHAUD"
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=transport) as c:
            body = (await c.get(url)).raise_for_status().json()
    except (httpx.HTTPError, ValueError) as e:
        raise unavailable from e
    result = body.get("result") or {}
    out: dict[str, float] = {}
    for asset, names in KRAKEN_PAIRS.items():
        row = next((result[n] for n in names if n in result), None)
        if row and row.get("c"):
            out[asset] = float(row["c"][0])
    if body.get("error") or set(out) != set(KRAKEN_PAIRS) or min(out.values()) <= 0:
        raise unavailable
    return out


# ── reading holdings ─────────────────────────────────────────────────────────
async def read(p: dict[str, Any], fields: dict[str, str], names: dict[str, Any],
               transport: httpx.AsyncBaseTransport | None = None) -> dict[str, Any]:
    """{"holdings": [{"asset", "quantity"}], "permissions", "account", "holderName"}."""
    if simulated():
        return rules.simulated_read(p, fields, names)
    check_available(p)
    async with httpx.AsyncClient(timeout=TIMEOUT, transport=transport) as c:
        try:
            if p["method"] == "address":
                return await _wallet(c, fields)
            if p["id"] == "binance":
                return await _binance(c, p, fields)
        except httpx.HTTPError as e:
            raise ApiError(503, "provider_unavailable", f"We couldn't reach {p['name']} just now. Try again in a few minutes.") from e
    raise ApiError(422, "provider_unavailable", f"We can't connect {p['name']} yet. Choose another account, or upload a statement instead.")


async def _wallet(c: httpx.AsyncClient, fields: dict[str, str]) -> dict[str, Any]:
    s = get_settings()
    address, network = fields["address"], fields["network"]
    if network == "bitcoin":
        r = await c.get(f"{s.collateral_esplora_url.rstrip('/')}/address/{urllib.parse.quote(address)}")
        r.raise_for_status()
        st = r.json().get("chain_stats") or {}
        sats = Decimal(int(st.get("funded_txo_sum", 0)) - int(st.get("spent_txo_sum", 0)))
        holdings = [{"asset": "BTC", "quantity": float(sats / SATS)}] if sats > 0 else []
    else:
        if not s.etherscan_api_key:
            raise ApiError(422, "provider_unavailable", "We can't read Ether wallets yet. Upload a statement instead.")
        r = await c.get("https://api.etherscan.io/v2/api", params={"chainid": "1", "module": "account", "action": "balance",
                                                                 "address": address, "tag": "latest", "apikey": s.etherscan_api_key})
        r.raise_for_status()
        body = r.json()
        if str(body.get("status")) != "1":
            raise ApiError(503, "provider_unavailable", "We couldn't read that wallet just now. Try again in a few minutes.")
        wei = Decimal(int(body.get("result") or 0))
        holdings = [{"asset": "ETH", "quantity": float(wei / WEI)}] if wei > 0 else []
    if not holdings:
        raise ApiError(422, "empty_wallet", "We couldn't find any Bitcoin or Ether at that address. Check it and try again.", {"field": "address"})
    return {"holdings": holdings, "permissions": "read_only", "account": None, "holderName": None}


def _binance_signed(fields: dict[str, str], path: str) -> tuple[str, dict[str, str]]:
    query = urllib.parse.urlencode({"timestamp": int(time.time() * 1000), "recvWindow": 10000})
    sig = hmac.new(fields["apiSecret"].encode(), query.encode(), hashlib.sha256).hexdigest()
    return f"https://api.binance.com{path}?{query}&signature={sig}", {"X-MBX-APIKEY": fields["apiKey"]}


async def _binance(c: httpx.AsyncClient, p: dict[str, Any], fields: dict[str, str]) -> dict[str, Any]:
    url, headers = _binance_signed(fields, "/sapi/v1/account/apiRestrictions")
    r = await c.get(url, headers=headers)
    if r.status_code in (400, 401):
        raise ApiError(422, "key_refused", "Binance didn't accept that key. Check it and try again.", {"field": "apiKey"})
    r.raise_for_status()
    perms = r.json()
    risky = [k for k in ("enableWithdrawals", "enableInternalTransfer", "enableSpotAndMarginTrading", "enableFutures", "enableMargin",
                         "permitsUniversalTransfer", "enableVanillaOptions", "enablePortfolioMarginTrading") if perms.get(k)]
    if risky or not perms.get("enableReading"):
        raise rules.not_read_only(p)
    url, headers = _binance_signed(fields, "/api/v3/account")
    r = await c.get(url, headers=headers)
    r.raise_for_status()
    balances = {b["asset"]: Decimal(b["free"]) + Decimal(b["locked"]) for b in r.json().get("balances") or []}
    holdings = [{"asset": a, "quantity": float(balances[a])} for a in ("BTC", "ETH") if balances.get(a, 0) > 0]
    return {"holdings": holdings, "permissions": "read_only", "account": None, "holderName": None}
