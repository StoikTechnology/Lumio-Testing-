"""
ABN verification on the Australian Business Register (ABR) — server side.

The browser's ABN lookup only helps the customer fill in the Business screen; the decision of
record never trusts it. `journey.harden` calls `verify()` for the ABN the customer entered and
replaces the ABR facts (status, entity name, registration dates, GST) with what the register
says — or strips them when the ABN can't be verified, so the engines treat ABN age and status
as unknown (a pending condition, never "Active ABN confirmed").

  * live:  ABR_GUID set → GET https://abr.business.gov.au/json/AbnDetails.aspx?abn=…&guid=…
           (JSONP: `callback({...})`), cached in Redis for 24 h by ABN (sealed: sole-trader
           entity names are personal information). Failures are cached for a minute so an ABR
           outage doesn't slow every live estimate.
  * dev:   no ABR_GUID and ENVIRONMENT development / test → a DEV-ONLY register of the four
           FICTIONAL demo businesses the web's demo lookup offers (app/services/abr_register.py).
           Never consulted in staging or production.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from app.core import cache
from app.core.config import get_settings
from app.core.security import open_sealed, seal
from app.services.abr_register import UNVERIFIED, VERIFIED_ABR, VERIFIED_DEMO, clean, demo_facts
from app.validation.requirements import valid_abn

log = logging.getLogger("lumio.abr")

ABR_URL = "https://abr.business.gov.au/json/AbnDetails.aspx"
TTL_S = 24 * 3600
FAILURE_TTL_S = 60
TIMEOUT_S = 4.0

_JSONP = re.compile(r"^\s*[\w$.]*\s*\(\s*(.*?)\s*\)\s*;?\s*$", re.S)

__all__ = ["UNVERIFIED", "VERIFIED_ABR", "VERIFIED_DEMO", "clean", "demo_register_enabled", "from_abr", "parse_jsonp", "verify"]


def demo_register_enabled() -> bool:
    s = get_settings()
    return not s.abr_guid and s.environment in ("development", "test")


def parse_jsonp(body: str) -> dict[str, Any]:
    """ABR JSON endpoints answer JSONP (`callback({...})`); plain JSON is accepted too."""
    m = _JSONP.match(body)
    data = json.loads(m.group(1) if m else body)
    if not isinstance(data, dict):
        raise ValueError("unexpected ABR payload")
    return data


def _date(v: Any) -> str:
    return str(v)[:10] if v else ""


def from_abr(d: dict[str, Any]) -> dict[str, Any] | None:
    """ABR AbnDetails payload → verified facts, or None when the ABR has no such ABN."""
    if d.get("Message") or not d.get("Abn") or not d.get("EntityName"):
        return None
    gst = _date(d.get("Gst"))
    return {
        "abn": clean(d["Abn"]),
        "entityName": str(d["EntityName"]),
        "entityType": str(d.get("EntityTypeName") or ""),
        "acn": clean(d.get("Acn")),
        "abnStatus": str(d.get("AbnStatus") or ""),
        "abnRegisteredFrom": _date(d.get("AbnStatusEffectiveFrom")),
        "gstRegistered": bool(gst),
        "gstRegisteredFrom": gst,
        "lookupSource": VERIFIED_ABR,
    }


async def _fetch(abn: str, guid: str, transport: httpx.AsyncBaseTransport | None) -> dict[str, Any] | None:
    async with httpx.AsyncClient(timeout=TIMEOUT_S, transport=transport) as c:
        res = await c.get(ABR_URL, params={"abn": abn, "guid": guid, "callback": "callback"})
    res.raise_for_status()
    return from_abr(parse_jsonp(res.text))


async def verify(abn: Any, *, transport: httpx.AsyncBaseTransport | None = None) -> dict[str, Any] | None:
    """Verified ABR facts for `abn`, or None when it can't be verified (invalid, not found,
    ABR unavailable, or no ABR_GUID outside development)."""
    n = clean(abn)
    if not valid_abn(n):
        return None
    guid = get_settings().abr_guid
    if not guid:
        if not demo_register_enabled():
            return None
        return demo_facts(n)

    key = f"abr:{n}"
    hit = await cache.get_json(key)
    if isinstance(hit, str):
        try:
            cached = open_sealed(hit, aad=key)
            return cached.get("facts") if isinstance(cached, dict) else None
        except (ValueError, KeyError) as e:  # rotated keys / corrupt entry → look it up again
            log.warning("abr cache entry unreadable: %s", e)
    try:
        facts = await _fetch(n, guid, transport)
    except (httpx.HTTPError, ValueError) as e:
        log.warning("ABR lookup failed: %s", type(e).__name__)
        await cache.set_json(key, seal({"facts": None, "failed": True}, aad=key), FAILURE_TTL_S)
        return None
    await cache.set_json(key, seal({"facts": facts}, aad=key), TTL_S)
    return facts
