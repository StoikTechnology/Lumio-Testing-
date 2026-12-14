"""Address search through Google Places API (New). No fallback provider: any failure answers 503."""

from __future__ import annotations

import asyncio
import logging
import re
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
from redis.exceptions import RedisError

from app.core import cache
from app.core.config import get_settings
from app.core.errors import ApiError

log = logging.getLogger("lumio.address")

PROVIDER = "google"
AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete"
DETAILS_URL = "https://places.googleapis.com/v1/places/{place_id}"
SUGGEST_FIELDS = "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat"
DETAILS_FIELDS = "id,formattedAddress,addressComponents,location"
PRIMARY_TYPES = ["street_address", "premise", "subpremise", "route"]
LANGUAGE = "en-AU"
MAX_SUGGESTIONS = 6
MIN_QUERY = 3
MAX_QUERY = 200
SESSION_PATTERN = r"^[A-Za-z0-9_-]{8,64}$"
PLACE_ID_PATTERN = r"^[A-Za-z0-9_-]{10,300}$"
CIRCUIT_OPEN_KEY = "cb:address:open"
CIRCUIT_FAIL_KEY = "cb:address:fail"
SUBURB_TYPES = ("locality", "postal_town", "sublocality_level_1", "sublocality")

UNAVAILABLE = "Address search isn't available right now. Enter your address below."
NOT_FOUND = "We couldn't find that address. Enter your address below."
RATE_LIMITED = "We're getting a lot of requests right now. Try again in a few seconds."

_client: httpx.AsyncClient | None = None
_gate: asyncio.Semaphore | None = None
_in_flight: dict[tuple[str, str], asyncio.Task[list[dict[str, str]]]] = {}
_stopped = True


def _unavailable() -> ApiError:
    return ApiError(503, "address_lookup_unavailable", UNAVAILABLE)


def create_client(transport: httpx.AsyncBaseTransport | None = None) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        http2=True,
        transport=transport,
        limits=httpx.Limits(max_connections=100, max_keepalive_connections=20, keepalive_expiry=30.0),
        timeout=httpx.Timeout(connect=1.5, read=3.5, write=2.0, pool=1.0),
    )


async def start(transport: httpx.AsyncBaseTransport | None = None) -> None:
    global _client, _gate, _stopped
    await stop()
    _client = create_client(transport)
    _gate = asyncio.Semaphore(get_settings().address_max_concurrency)
    _stopped = False


async def stop() -> None:
    global _client, _gate, _stopped
    _stopped = True
    tasks = list(_in_flight.values())
    for t in tasks:
        t.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    _in_flight.clear()
    if _client is not None:
        await _client.aclose()
    _client, _gate = None, None


def _ready() -> tuple[httpx.AsyncClient, asyncio.Semaphore]:
    if _stopped or _client is None or _client.is_closed or _gate is None:
        log.warning("address lookup", extra={"provider": PROVIDER, "error_type": "not_running"})
        raise _unavailable()
    return _client, _gate


def normalize(q: str) -> str:
    return " ".join(q.split())


async def check_rate(kind: str, ip: str) -> None:
    s = get_settings()
    for bucket, limit in (
        (f"address-{kind}:{ip}", getattr(s, f"rate_limit_address_{kind}")),
        (f"address-{kind}:global", getattr(s, f"rate_limit_address_{kind}_global")),
    ):
        allowed, retry = await cache.hit(bucket, limit)
        if not allowed:
            raise ApiError(429, "rate_limited", RATE_LIMITED, headers={"Retry-After": str(retry)})


async def _circuit_open() -> bool:
    try:
        return bool(await cache.redis().exists(CIRCUIT_OPEN_KEY))
    except RedisError as e:
        log.warning("address circuit unavailable", extra={"provider": PROVIDER, "error_type": type(e).__name__})
        return False


async def _record_failure() -> None:
    s = get_settings()
    now = time.time()
    try:
        pipe = cache.redis().pipeline(transaction=True)
        pipe.zremrangebyscore(CIRCUIT_FAIL_KEY, 0, now - s.address_circuit_window_s)
        pipe.zadd(CIRCUIT_FAIL_KEY, {f"{now}:{uuid.uuid4().hex}": now})
        pipe.zcard(CIRCUIT_FAIL_KEY)
        pipe.expire(CIRCUIT_FAIL_KEY, s.address_circuit_window_s + 1)
        _, _, count, _ = await pipe.execute()
        if count >= s.address_circuit_failures:
            await cache.redis().set(CIRCUIT_OPEN_KEY, b"1", ex=s.address_circuit_open_s)
    except RedisError as e:
        log.warning("address circuit unavailable", extra={"provider": PROVIDER, "error_type": type(e).__name__})


@asynccontextmanager
async def _slot(g: asyncio.Semaphore) -> AsyncIterator[None]:
    if g.locked():
        log.warning("address lookup busy", extra={"provider": PROVIDER, "error_type": "concurrency_limit"})
        raise _unavailable()
    await g.acquire()
    try:
        yield
    finally:
        g.release()


async def _request(method: str, url: str, **kw: Any) -> httpx.Response:
    key = get_settings().google_maps_api_key
    if not key:
        log.warning("address lookup", extra={"provider": PROVIDER, "error_type": "not_configured"})
        raise _unavailable()
    if await _circuit_open():
        log.warning("address lookup", extra={"provider": PROVIDER, "circuit_open": True})
        raise _unavailable()
    headers = {"X-Goog-Api-Key": key, **kw.pop("headers", {})}
    http, g = _ready()
    async with _slot(g):
        t0 = time.perf_counter()
        try:
            res = await http.request(method, url, headers=headers, **kw)
        except (httpx.TimeoutException, httpx.NetworkError) as e:
            await _record_failure()
            log.warning("address lookup", extra={"provider": PROVIDER, "error_type": type(e).__name__, "latency_ms": _ms(t0)})
            raise _unavailable() from None
        except httpx.HTTPError as e:
            log.warning("address lookup", extra={"provider": PROVIDER, "error_type": type(e).__name__, "latency_ms": _ms(t0)})
            raise _unavailable() from None
    log.info("address lookup", extra={"provider": PROVIDER, "status": res.status_code, "latency_ms": _ms(t0)})
    if res.status_code >= 500:
        await _record_failure()
        raise _unavailable()
    return res


def _ms(t0: float) -> float:
    return round((time.perf_counter() - t0) * 1000, 1)


def _json(res: httpx.Response) -> dict[str, Any]:
    if res.status_code != 200:
        raise _unavailable()
    try:
        data = res.json()
    except ValueError:
        raise _unavailable() from None
    if not isinstance(data, dict):
        raise _unavailable()
    return data


def _dict(v: Any) -> dict[str, Any]:
    return v if isinstance(v, dict) else {}


def _list(v: Any) -> list[Any]:
    if v is None:
        return []
    if not isinstance(v, list):
        raise _unavailable()
    return v


def _str(v: Any) -> str:
    return v if isinstance(v, str) else ""


def _text(v: Any) -> str:
    return _str(v.get("text")) if isinstance(v, dict) else ""


def _coord(v: Any) -> float | None:
    return float(v) if isinstance(v, int | float) and not isinstance(v, bool) else None


def to_suggestions(data: dict[str, Any]) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    for s in _list(data.get("suggestions")):
        p = s.get("placePrediction") if isinstance(s, dict) else None
        if not isinstance(p, dict):
            continue
        pid, full = _str(p.get("placeId")), _text(p.get("text"))
        if not pid or not full:
            continue
        sf = _dict(p.get("structuredFormat"))
        out.append({"id": pid, "text": _text(sf.get("mainText")) or full, "secondary": _text(sf.get("secondaryText")), "full": full})
        if len(out) == MAX_SUGGESTIONS:
            break
    return out


def to_address(data: dict[str, Any], place_id: str) -> dict[str, Any]:
    by_type: dict[str, dict[str, Any]] = {}
    for c in _list(data.get("addressComponents")):
        if not isinstance(c, dict):
            continue
        for t in _list(c.get("types")):
            if isinstance(t, str):
                by_type.setdefault(t, c)

    def long(t: str) -> str:
        return _str(by_type.get(t, {}).get("longText"))

    def short(t: str) -> str:
        return _str(by_type.get(t, {}).get("shortText"))

    number, route = long("street_number"), long("route")
    loc = _dict(data.get("location"))
    lat, lng = loc.get("latitude"), loc.get("longitude")
    formatted = re.sub(r",\s*Australia$", "", _str(data.get("formattedAddress")))
    return {
        "placeId": _str(data.get("id")) or place_id,
        "unit": long("subpremise"),
        "streetNumber": number,
        "route": route,
        "street": " ".join(x for x in (number, route) if x),
        "suburb": next((v for v in map(long, SUBURB_TYPES) if v), ""),
        "state": short("administrative_area_level_1"),
        "postcode": long("postal_code"),
        "country": short("country"),
        "lat": _coord(lat),
        "lng": _coord(lng),
        "formatted": formatted,
    }


async def _autocomplete(q: str, session: str | None) -> list[dict[str, str]]:
    body: dict[str, Any] = {"input": q, "includedRegionCodes": ["au"], "languageCode": LANGUAGE, "includedPrimaryTypes": PRIMARY_TYPES}
    if session:
        body["sessionToken"] = session
    res = await _request(
        "POST", AUTOCOMPLETE_URL, json=body, headers={"Content-Type": "application/json", "X-Goog-FieldMask": SUGGEST_FIELDS}
    )
    return to_suggestions(_json(res))


def _forget(key: tuple[str, str], task: asyncio.Task[list[dict[str, str]]]) -> None:
    if _in_flight.get(key) is task:
        del _in_flight[key]
    if not task.cancelled():
        task.exception()


async def suggest(q: str, session: str | None) -> list[dict[str, str]]:
    _ready()
    key = (q.lower(), session or "")
    task = _in_flight.get(key)
    if task is None:
        task = asyncio.create_task(_autocomplete(q, session))
        _in_flight[key] = task
        task.add_done_callback(lambda t: _forget(key, t))
    return await asyncio.shield(task)


async def details(place_id: str, session: str | None) -> dict[str, Any]:
    _ready()
    params = {"languageCode": LANGUAGE}
    if session:
        params["sessionToken"] = session
    res = await _request("GET", DETAILS_URL.format(place_id=place_id), params=params, headers={"X-Goog-FieldMask": DETAILS_FIELDS})
    if res.status_code == 404:
        raise ApiError(404, "address_not_found", NOT_FOUND)
    return to_address(_json(res), place_id)
