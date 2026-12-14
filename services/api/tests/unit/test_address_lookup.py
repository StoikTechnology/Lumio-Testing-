"""GET /v1/lookup/address: Google Places (New) proxy, with a mocked transport and an in-memory Redis."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Callable
from typing import Any

import hpack
import httpcore
import httpx
import pytest
import pytest_asyncio
from hyperframe.frame import DataFrame, HeadersFrame, SettingsFrame
from redis.exceptions import ConnectionError as RedisConnectionError

from app.core import cache
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.logging import JsonFormatter, setup_logging
from app.main import create_app
from app.services import address_lookup as lookup

KEY = "test-google-key-123"
SESSION = "sess_abcdef12"
PLACE = "ChIJ_test_place_000001"

AUTOCOMPLETE = {
    "suggestions": [
        {
            "placePrediction": {
                "placeId": f"ChIJplace{i:04d}xx",
                "text": {"text": f"{i} Wattle Grove, Kallaroo NSW 2000, Australia"},
                "structuredFormat": {"mainText": {"text": f"{i} Wattle Grove"}, "secondaryText": {"text": "Kallaroo NSW 2000, Australia"}},
            }
        }
        for i in range(1, 9)
    ]
}

DETAILS = {
    "id": PLACE,
    "formattedAddress": "4/17 Wattle Grove, Kallaroo NSW 2000, Australia",
    "location": {"latitude": -33.86, "longitude": 151.2},
    "addressComponents": [
        {"longText": "4", "shortText": "4", "types": ["subpremise"]},
        {"longText": "17", "shortText": "17", "types": ["street_number"]},
        {"longText": "Wattle Grove", "shortText": "Wattle Gr", "types": ["route"]},
        {"longText": "Kallaroo", "shortText": "Kallaroo", "types": ["locality", "political"]},
        {"longText": "New South Wales", "shortText": "NSW", "types": ["administrative_area_level_1", "political"]},
        {"longText": "Australia", "shortText": "AU", "types": ["country", "political"]},
        {"longText": "2000", "shortText": "2000", "types": ["postal_code"]},
    ],
}


class FakePipe:
    def __init__(self, r: FakeRedis):
        self.r, self.ops = r, []

    def __getattr__(self, name: str) -> Callable[..., None]:
        return lambda *a, **kw: self.ops.append((name, a, kw))

    async def execute(self) -> list[Any]:
        return [await getattr(self.r, name)(*a, **kw) for name, a, kw in self.ops]


class FakeRedis:
    """In-memory Redis: strings, counters and sorted sets, with expiry on time.time()."""

    def __init__(self) -> None:
        self.data: dict[str, Any] = {}
        self.expiry: dict[str, float] = {}
        self.calls = 0
        self.down = False

    def _use(self) -> None:
        self.calls += 1
        if self.down:
            raise RedisConnectionError("down")
        now = time.time()
        for k in [k for k, at in self.expiry.items() if at <= now]:
            self.data.pop(k, None)
            del self.expiry[k]

    def pipeline(self, transaction: bool = True) -> FakePipe:
        return FakePipe(self)

    async def incr(self, key: str) -> int:
        self._use()
        self.data[key] = int(self.data.get(key, 0)) + 1
        return self.data[key]

    async def expire(self, key: str, ttl: int) -> bool:
        self._use()
        if key in self.data:
            self.expiry[key] = time.time() + ttl
        return key in self.data

    async def exists(self, key: str) -> int:
        self._use()
        return int(key in self.data)

    async def set(self, key: str, value: Any, ex: int | None = None, nx: bool = False) -> bool:
        self._use()
        self.data[key] = value
        self.expiry.pop(key, None)
        if ex is not None:
            self.expiry[key] = time.time() + ex
        return True

    async def zremrangebyscore(self, key: str, lo: float, hi: float) -> int:
        self._use()
        z = self.data.get(key, {})
        gone = [m for m, score in z.items() if lo <= score <= hi]
        for m in gone:
            del z[m]
        return len(gone)

    async def zadd(self, key: str, mapping: dict[str, float]) -> int:
        self._use()
        self.data.setdefault(key, {}).update(mapping)
        return len(mapping)

    async def zcard(self, key: str) -> int:
        self._use()
        return len(self.data.get(key, {}))

    async def aclose(self) -> None:
        pass


class Google:
    """Mock Places API: records requests; `hold` blocks responses until released."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.respond: Callable[[httpx.Request], httpx.Response] = self.ok
        self.hold: asyncio.Event | None = None

    def ok(self, req: httpx.Request) -> httpx.Response:
        if req.url.path.endswith(":autocomplete"):
            return httpx.Response(200, json=AUTOCOMPLETE)
        return httpx.Response(200, json=DETAILS)

    async def __call__(self, req: httpx.Request) -> httpx.Response:
        self.requests.append(req)
        if self.hold is not None:
            await self.hold.wait()
        return self.respond(req)


async def until(cond: Callable[[], bool], timeout: float = 1.0) -> None:
    async with asyncio.timeout(timeout):
        while not cond():
            await asyncio.sleep(0.001)


@pytest.fixture
def settings(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "google_maps_api_key", KEY)
    return s


@pytest.fixture
def redis(monkeypatch):
    r = FakeRedis()
    monkeypatch.setattr(cache, "_redis", r)
    return r


@pytest_asyncio.fixture
async def google(settings, redis):
    g = Google()
    await lookup.start(transport=httpx.MockTransport(g))
    yield g
    await lookup.stop()


@pytest_asyncio.fixture
async def api_unstarted():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app()), base_url="http://test") as c:
        yield c


@pytest_asyncio.fixture
async def api(google):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app()), base_url="http://test") as c:
        yield c


# ── suggest ──────────────────────────────────────────────────────────────────
async def test_short_query_answers_empty_without_redis_or_google(api, google, redis):
    for q in ("", "   ", "  1   ", " ab "):
        r = await api.get("/v1/lookup/address", params={"q": q, "session": SESSION})
        assert r.status_code == 200 and r.json() == {"provider": "google", "suggestions": []}
    assert google.requests == [] and redis.calls == 0


async def test_long_query_is_422(api, google):
    r = await api.get("/v1/lookup/address", params={"q": "x" * 201})
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_request"
    assert (await api.get("/v1/lookup/address", params={"q": "x" * 200})).status_code == 200
    assert len(google.requests) == 1


async def test_whitespace_only_query_is_empty_not_422(api, google, redis):
    r = await api.get("/v1/lookup/address", params={"q": " " * 5000 + "ab" + " " * 5000})
    assert r.status_code == 200 and r.json()["suggestions"] == []
    assert google.requests == [] and redis.calls == 0


async def test_invalid_session_is_422(api, google):
    for bad in ("short", "has space in it", "x" * 65, "bad!chars12"):
        assert (await api.get("/v1/lookup/address", params={"q": "17 Wattle", "session": bad})).status_code == 422
    assert google.requests == []


async def test_suggest_maps_at_most_six_and_locks_the_request(api, google):
    r = await api.get("/v1/lookup/address", params={"q": "  17   Wattle  Grove ", "session": SESSION})
    assert r.status_code == 200
    body = r.json()
    assert body["provider"] == "google" and len(body["suggestions"]) == 6
    assert body["suggestions"][0] == {
        "id": "ChIJplace0001xx",
        "text": "1 Wattle Grove",
        "secondary": "Kallaroo NSW 2000, Australia",
        "full": "1 Wattle Grove, Kallaroo NSW 2000, Australia",
    }
    (req,) = google.requests
    assert req.method == "POST" and str(req.url) == lookup.AUTOCOMPLETE_URL
    assert req.headers["X-Goog-Api-Key"] == KEY and req.headers["Content-Type"] == "application/json"
    assert req.headers["X-Goog-FieldMask"] == lookup.SUGGEST_FIELDS
    assert json.loads(req.content) == {
        "input": "17 Wattle Grove",
        "includedRegionCodes": ["au"],
        "languageCode": "en-AU",
        "includedPrimaryTypes": ["street_address", "premise", "subpremise", "route"],
        "sessionToken": SESSION,
    }


async def test_suggest_without_session_omits_the_token(api, google):
    assert (await api.get("/v1/lookup/address", params={"q": "17 Wattle"})).status_code == 200
    assert "sessionToken" not in json.loads(google.requests[0].content)


async def test_suggest_skips_malformed_predictions(api, google):
    google.respond = lambda _: httpx.Response(
        200,
        json={
            "suggestions": [
                {"queryPrediction": {}},
                {"placePrediction": {"placeId": "ChIJx1234567"}},
                {"placePrediction": {"placeId": "ChIJok123456", "text": {"text": "Full text"}}},
            ]
        },
    )
    r = await api.get("/v1/lookup/address", params={"q": "17 Wattle"})
    assert r.json()["suggestions"] == [{"id": "ChIJok123456", "text": "Full text", "secondary": "", "full": "Full text"}]


# ── details ──────────────────────────────────────────────────────────────────
async def test_invalid_place_id_is_422(api, google):
    for bad in ("short", "a" * 301, "ChIJ.bad.place.id", "ChIJ%20bad%20place"):
        assert (await api.get(f"/v1/lookup/address/{bad}")).status_code == 422, bad
    assert google.requests == []


async def test_details_parses_australian_components(api, google):
    r = await api.get(f"/v1/lookup/address/{PLACE}", params={"session": SESSION})
    assert r.status_code == 200
    assert r.json() == {
        "provider": "google",
        "address": {
            "placeId": PLACE,
            "unit": "4",
            "streetNumber": "17",
            "route": "Wattle Grove",
            "street": "17 Wattle Grove",
            "suburb": "Kallaroo",
            "state": "NSW",
            "postcode": "2000",
            "country": "AU",
            "lat": -33.86,
            "lng": 151.2,
            "formatted": "4/17 Wattle Grove, Kallaroo NSW 2000",
        },
    }
    (req,) = google.requests
    assert req.method == "GET" and req.url.path == f"/v1/places/{PLACE}"
    assert dict(req.url.params) == {"languageCode": "en-AU", "sessionToken": SESSION}
    assert req.headers["X-Goog-FieldMask"] == "id,formattedAddress,addressComponents,location"
    assert req.headers["X-Goog-Api-Key"] == KEY


async def test_details_without_session_omits_the_token(api, google):
    assert (await api.get(f"/v1/lookup/address/{PLACE}")).status_code == 200
    assert dict(google.requests[0].url.params) == {"languageCode": "en-AU"}


@pytest.mark.parametrize("types", [["postal_town"], ["sublocality_level_1", "sublocality"], ["sublocality"]])
def test_suburb_fallbacks(types):
    comps = [c for c in DETAILS["addressComponents"] if "locality" not in c["types"]] + [{"longText": "Fallback", "types": types}]
    a = lookup.to_address({**DETAILS, "addressComponents": comps}, PLACE)
    assert a["suburb"] == "Fallback" and a["unit"] == "4"


def test_locality_wins_over_fallbacks():
    comps = [{"longText": "Sub", "types": ["sublocality"]}, *DETAILS["addressComponents"]]
    assert lookup.to_address({**DETAILS, "addressComponents": comps}, PLACE)["suburb"] == "Kallaroo"


def test_sparse_details():
    a = lookup.to_address({}, PLACE)
    assert a["placeId"] == PLACE and a["street"] == "" and a["lat"] is None and a["formatted"] == ""


async def test_details_404_does_not_trip_the_circuit(api, google, redis, settings):
    google.respond = lambda _: httpx.Response(404, json={"error": {"code": 404}})
    for _ in range(settings.address_circuit_failures + 1):
        r = await api.get(f"/v1/lookup/address/{PLACE}")
        assert r.status_code == 404 and r.json()["error"]["code"] == "address_not_found"
    assert lookup.CIRCUIT_OPEN_KEY not in redis.data


# ── fail closed ─────────────────────────────────────────────────────────────
async def test_missing_key_is_503(api, google, monkeypatch, settings):
    monkeypatch.setattr(settings, "google_maps_api_key", "")
    for url in ("/v1/lookup/address?q=17%20Wattle", f"/v1/lookup/address/{PLACE}"):
        r = await api.get(url)
        assert r.status_code == 503 and r.json()["error"] == {
            "code": "address_lookup_unavailable",
            "message": lookup.UNAVAILABLE,
            "details": None,
        }
    assert google.requests == []


@pytest.mark.parametrize("status", [400, 403, 429])
async def test_other_4xx_is_503_without_tripping(api, google, redis, settings, status):
    google.respond = lambda _: httpx.Response(status, json={})
    for _ in range(settings.address_circuit_failures + 1):
        assert (await api.get("/v1/lookup/address", params={"q": "17 Wattle"})).status_code == 503
    assert lookup.CIRCUIT_OPEN_KEY not in redis.data
    assert len(google.requests) == settings.address_circuit_failures + 1


def _timeout(req: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("slow", request=req)


@pytest.mark.parametrize("respond", [_timeout, lambda _: httpx.Response(502), lambda _: httpx.Response(200, content=b"not json")])
async def test_upstream_failures_are_503(api, google, respond):
    google.respond = respond
    r = await api.get("/v1/lookup/address", params={"q": "17 Wattle"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "address_lookup_unavailable"


@pytest.mark.parametrize("respond", [_timeout, lambda _: httpx.Response(500), lambda _: httpx.Response(503)])
async def test_circuit_opens_after_upstream_failures(api, google, redis, settings, respond):
    google.respond = respond
    n = settings.address_circuit_failures
    for i in range(n):
        assert (await api.get("/v1/lookup/address", params={"q": f"17 Wattle {i}"})).status_code == 503
    assert redis.data[lookup.CIRCUIT_OPEN_KEY]
    google.respond = google.ok
    google.hold = asyncio.Event()
    for url in ("/v1/lookup/address?q=18%20Wattle", f"/v1/lookup/address/{PLACE}"):
        r = await asyncio.wait_for(api.get(url), timeout=0.25)
        assert r.status_code == 503 and r.json()["error"]["code"] == "address_lookup_unavailable"
    assert len(google.requests) == n


async def test_circuit_check_fails_open_when_redis_is_down(api, google, redis):
    redis.down = True
    assert (await api.get("/v1/lookup/address", params={"q": "17 Wattle"})).status_code == 200
    google.respond = _timeout
    assert (await api.get("/v1/lookup/address", params={"q": "18 Wattle"})).status_code == 503


@pytest.fixture
def clock(monkeypatch):
    now = [30_000.0 * 30 + 20]
    monkeypatch.setattr(time, "time", lambda: now[0])
    return now


async def fail_once(api: httpx.AsyncClient, i: int) -> None:
    assert (await api.get("/v1/lookup/address", params={"q": f"{i} Failing St"})).status_code == 503


async def test_circuit_counts_failures_across_a_window_boundary(api, google, redis, clock):
    google.respond = _timeout
    for i in range(5):
        await fail_once(api, i)
        clock[0] += 3
    assert lookup.CIRCUIT_OPEN_KEY in redis.data


async def test_circuit_forgets_failures_older_than_the_window(api, google, redis, clock, settings):
    google.respond = _timeout
    for i in range(4):
        await fail_once(api, i)
    clock[0] += settings.address_circuit_window_s + 1
    await fail_once(api, 9)
    assert lookup.CIRCUIT_OPEN_KEY not in redis.data
    for i in range(3):
        await fail_once(api, 10 + i)
    assert lookup.CIRCUIT_OPEN_KEY not in redis.data
    await fail_once(api, 20)
    assert lookup.CIRCUIT_OPEN_KEY in redis.data


async def test_open_circuit_closes_after_its_ttl(api, google, redis, clock, settings):
    google.respond = _timeout
    for i in range(5):
        await fail_once(api, i)
    google.respond = google.ok
    clock[0] += settings.address_circuit_open_s - 1
    assert (await api.get("/v1/lookup/address", params={"q": "17 Wattle"})).status_code == 503
    assert len(google.requests) == 5
    clock[0] += 2
    assert (await api.get("/v1/lookup/address", params={"q": "17 Wattle"})).status_code == 200
    assert len(google.requests) == 6


async def test_circuit_evicts_only_failures_older_than_the_window(api, google, redis, clock, settings):
    google.respond = _timeout
    for step in (0, 10, 10, 5):
        clock[0] += step
        await fail_once(api, step)
    clock[0] += 6
    await fail_once(api, 99)
    assert lookup.CIRCUIT_OPEN_KEY not in redis.data and len(redis.data[lookup.CIRCUIT_FAIL_KEY]) == 4
    clock[0] += 1
    await fail_once(api, 100)
    assert lookup.CIRCUIT_OPEN_KEY in redis.data and len(redis.data[lookup.CIRCUIT_FAIL_KEY]) == 5


def _raise(exc: type[httpx.HTTPError]) -> Callable[[httpx.Request], httpx.Response]:
    def respond(req: httpx.Request) -> httpx.Response:
        raise exc("boom") if exc is not httpx.DecodingError else exc("boom", request=req)

    return respond


@pytest.mark.parametrize("exc", [httpx.DecodingError, httpx.LocalProtocolError, httpx.RemoteProtocolError, httpx.UnsupportedProtocol])
async def test_non_network_http_errors_are_503_without_tripping(api, google, redis, settings, exc):
    google.respond = _raise(exc)
    for i in range(settings.address_circuit_failures + 1):
        assert (await api.get("/v1/lookup/address", params={"q": f"{i} Wattle"})).status_code == 503
    assert lookup.CIRCUIT_OPEN_KEY not in redis.data


@pytest.mark.parametrize("exc", [httpx.ConnectError, httpx.ReadError, httpx.ConnectTimeout, httpx.PoolTimeout])
async def test_network_errors_trip_the_circuit(api, google, redis, settings, exc):
    google.respond = _raise(exc)
    for i in range(settings.address_circuit_failures):
        assert (await api.get("/v1/lookup/address", params={"q": f"{i} Wattle"})).status_code == 503
    assert lookup.CIRCUIT_OPEN_KEY in redis.data


MALFORMED_SUGGEST = [[], "x", {"suggestions": "x"}, {"suggestions": {"a": 1}}, {"suggestions": 5}]
MALFORMED_DETAILS = [[], {"addressComponents": "x"}, {"addressComponents": {"a": 1}}, {"addressComponents": [{"types": "locality"}]},
                     {"addressComponents": [{"types": 5}]}]  # fmt: skip


@pytest.mark.parametrize("payload", MALFORMED_SUGGEST)
async def test_malformed_suggest_payload_is_503(api, google, payload):
    google.respond = lambda _: httpx.Response(200, json=payload)
    r = await api.get("/v1/lookup/address", params={"q": "17 Wattle"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "address_lookup_unavailable"


@pytest.mark.parametrize("payload", MALFORMED_DETAILS)
async def test_malformed_details_payload_is_503(api, google, payload):
    google.respond = lambda _: httpx.Response(200, json=payload)
    r = await api.get(f"/v1/lookup/address/{PLACE}")
    assert r.status_code == 503 and r.json()["error"]["code"] == "address_lookup_unavailable"


async def test_odd_values_inside_valid_shapes_are_ignored(api, google):
    google.respond = lambda _: httpx.Response(200, json={
        "id": 7, "formattedAddress": ["x"], "location": {"latitude": True, "longitude": "151"},
        "addressComponents": [None, "x", {"types": [None, ["locality"], "route"], "longText": 5}, {"types": ["locality"], "longText": "Kallaroo"}]})  # fmt: skip
    r = await api.get(f"/v1/lookup/address/{PLACE}")
    a = r.json()["address"]
    assert r.status_code == 200 and a["placeId"] == PLACE and a["suburb"] == "Kallaroo" and a["route"] == "" and a["lat"] is None


# ── lifecycle ───────────────────────────────────────────────────────────────
async def test_stop_cancels_in_flight_lookups_and_blocks_new_clients(google):
    google.hold = asyncio.Event()
    pending = asyncio.create_task(lookup.suggest("17 Wattle", None))
    await until(lambda: bool(google.requests))
    await asyncio.wait_for(lookup.stop(), timeout=1)
    assert lookup._in_flight == {} and lookup._client is None
    with pytest.raises(asyncio.CancelledError):
        await pending
    with pytest.raises(ApiError) as e:
        await lookup.suggest("18 Wattle", None)
    assert e.value.status == 503 and lookup._client is None


async def test_lookups_before_start_are_503(settings, redis, api_unstarted):
    await lookup.stop()
    for url in ("/v1/lookup/address?q=17%20Wattle", f"/v1/lookup/address/{PLACE}"):
        r = await api_unstarted.get(url)
        assert r.status_code == 503 and r.json()["error"]["code"] == "address_lookup_unavailable"
    assert lookup._client is None and lookup._gate is None and lookup._in_flight == {}


async def test_closed_client_is_503_and_not_recreated(api, google):
    held = lookup._client
    assert held is not None
    await held.aclose()
    for url in ("/v1/lookup/address?q=17%20Wattle", f"/v1/lookup/address/{PLACE}"):
        assert (await api.get(url)).status_code == 503
    assert lookup._client is held and google.requests == [] and lookup._in_flight == {}


async def test_new_lookups_are_503_while_stop_is_draining(google):
    google.hold = asyncio.Event()
    pending = asyncio.create_task(lookup.suggest("17 Wattle", None))
    await until(lambda: bool(google.requests))
    stopping = asyncio.create_task(lookup.stop())
    await asyncio.sleep(0)
    assert not stopping.done() and lookup._in_flight
    for call in (lookup.suggest("17 Wattle", None), lookup.suggest("18 Wattle", None), lookup.details(PLACE, None)):
        with pytest.raises(ApiError) as e:
            await call
        assert e.value.status == 503
    await asyncio.wait_for(stopping, timeout=1)
    with pytest.raises(asyncio.CancelledError):
        await pending
    assert len(google.requests) == 1 and lookup._in_flight == {}


async def test_lifespan_starts_and_stops_the_pool(settings, redis):
    app = create_app()
    async with app.router.lifespan_context(app):
        assert lookup._client is not None and not lookup._client.is_closed
        held = lookup._client
    assert lookup._client is None and held.is_closed


# ── concurrency ─────────────────────────────────────────────────────────────
async def test_full_gate_fails_fast_without_queuing(monkeypatch, settings, redis):
    monkeypatch.setattr(settings, "address_max_concurrency", 2)
    g = Google()
    g.hold = asyncio.Event()
    await lookup.start(transport=httpx.MockTransport(g))
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app()), base_url="http://test") as api:
            held = [asyncio.create_task(api.get("/v1/lookup/address", params={"q": f"{i} Wattle"})) for i in range(2)]
            await until(lambda: len(g.requests) == 2)
            r = await asyncio.wait_for(api.get("/v1/lookup/address", params={"q": "9 Wattle"}), timeout=1)
            assert r.status_code == 503 and r.json()["error"]["code"] == "address_lookup_unavailable"
            assert len(g.requests) == 2
            g.hold.set()
            assert [x.status_code for x in await asyncio.gather(*held)] == [200, 200]
            assert (await api.get("/v1/lookup/address", params={"q": "9 Wattle"})).status_code == 200
    finally:
        await lookup.stop()


async def test_singleflight_shares_one_upstream_call(api, google):
    google.hold = asyncio.Event()
    calls = [
        asyncio.create_task(api.get("/v1/lookup/address", params={"q": q, "session": SESSION}))
        for q in ("17 Wattle", "17  WATTLE", " 17 wattle ")
    ]
    await until(lambda: bool(google.requests))
    for _ in range(5):
        await asyncio.sleep(0)
    google.hold.set()
    res = await asyncio.gather(*calls)
    assert [r.status_code for r in res] == [200, 200, 200] and res[0].json() == res[1].json() == res[2].json()
    assert len(google.requests) == 1 and lookup._in_flight == {}


async def test_singleflight_keys_on_session(api, google):
    google.hold = asyncio.Event()
    calls = [
        asyncio.create_task(api.get("/v1/lookup/address", params={"q": "17 Wattle", "session": s})) for s in ("sessAAAA1", "sessBBBB2")
    ]
    await until(lambda: len(google.requests) == 2)
    google.hold.set()
    await asyncio.gather(*calls)
    assert lookup._in_flight == {}


async def test_singleflight_survives_a_cancelled_first_caller(google):
    google.hold = asyncio.Event()
    first = asyncio.create_task(lookup.suggest("17 Wattle", None))
    await until(lambda: bool(google.requests))
    second = asyncio.create_task(lookup.suggest("17 wattle", None))
    await asyncio.sleep(0)
    first.cancel()
    with pytest.raises(asyncio.CancelledError):
        await first
    google.hold.set()
    assert len(await second) == 6
    assert len(google.requests) == 1 and lookup._in_flight == {}


async def test_singleflight_cleans_up_when_every_caller_is_cancelled(google):
    google.hold = asyncio.Event()
    only = asyncio.create_task(lookup.suggest("17 Wattle", None))
    await until(lambda: bool(google.requests))
    only.cancel()
    with pytest.raises(asyncio.CancelledError):
        await only
    google.respond = _timeout
    google.hold.set()
    await until(lambda: not lookup._in_flight)


# ── rate limits ─────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("path", "kind"), [("/v1/lookup/address?q=17%20Wattle", "suggest"), (f"/v1/lookup/address/{PLACE}", "details")])
async def test_per_ip_rate_limit(api, google, monkeypatch, settings, path, kind):
    monkeypatch.setattr(settings, f"rate_limit_address_{kind}", 2)
    assert [(await api.get(path)).status_code for _ in range(2)] == [200, 200]
    r = await api.get(path)
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited" and int(r.headers["Retry-After"]) > 0
    assert len(google.requests) == 2


@pytest.mark.parametrize(("path", "kind"), [("/v1/lookup/address?q=17%20Wattle", "suggest"), (f"/v1/lookup/address/{PLACE}", "details")])
async def test_global_rate_limit_spans_ips(google, monkeypatch, settings, path, kind):
    monkeypatch.setattr(settings, f"rate_limit_address_{kind}_global", 3)
    app = create_app()

    async def from_ip(i: int) -> httpx.Response:
        transport = httpx.ASGITransport(app=app, client=(f"203.0.113.{i}", 4000))
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
            return await c.get(path)

    assert [(await from_ip(i)).status_code for i in range(3)] == [200, 200, 200]
    r = await from_ip(9)
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0
    assert len(google.requests) == 3


# ── privacy ─────────────────────────────────────────────────────────────────
async def test_logs_never_carry_the_query_address_or_key(api, google, caplog):
    caplog.set_level(logging.DEBUG)
    await api.get("/v1/lookup/address", params={"q": "17 Wattle Grove Kallaroo", "session": SESSION})
    await api.get(f"/v1/lookup/address/{PLACE}", params={"session": SESSION})
    google.respond = _timeout
    await api.get("/v1/lookup/address", params={"q": "99 Secret Lane Hiddenvale"})
    fmt = JsonFormatter()
    lines = "\n".join(fmt.format(r) for r in caplog.records)
    assert "address lookup" in lines
    for secret in ("Wattle", "Kallaroo", "Secret Lane", "Hiddenvale", KEY, SESSION, PLACE):
        assert secret not in lines, secret
    allowed = {"provider", "status", "latency_ms", "circuit_open", "error_type"}
    for r in caplog.records:
        if r.name == "lumio.address":
            assert set(vars(r)) - set(vars(logging.LogRecord("x", 0, "x", 0, "x", None, None))) - {"message", "asctime"} <= allowed


def h2_transport(body: bytes) -> httpx.AsyncHTTPTransport:
    """Real HTTP/2 framing and hpack header encoding over an in-memory socket."""
    t = httpx.AsyncHTTPTransport(http2=True)
    frames = [
        SettingsFrame().serialize(),
        HeadersFrame(
            1, hpack.Encoder().encode([(b":status", b"200"), (b"content-type", b"application/json")]), flags=["END_HEADERS"]
        ).serialize(),
        DataFrame(1, body, flags=["END_STREAM"]).serialize(),
    ]
    t._pool = httpcore.AsyncConnectionPool(http2=True, network_backend=httpcore.AsyncMockBackend(frames, http2=True))
    return t


async def _h2_details(caplog) -> str:
    caplog.clear()
    await lookup.start(transport=h2_transport(json.dumps(DETAILS).encode()))
    try:
        assert (await lookup.details(PLACE, SESSION))["suburb"] == "Kallaroo"
    finally:
        await lookup.stop()
    return "\n".join(r.getMessage() for r in caplog.records)


async def test_h2_debug_logging_never_carries_the_key(settings, redis, caplog, monkeypatch):
    for name in ("httpx", "httpcore", "hpack"):
        monkeypatch.setattr(logging.getLogger(name), "level", logging.NOTSET)
    caplog.set_level(logging.DEBUG)
    leaked = await _h2_details(caplog)
    assert KEY in leaked and PLACE in leaked, "the h2 path should log headers when unsuppressed"

    setup_logging("DEBUG")
    logging.getLogger().addHandler(caplog.handler)
    try:
        lines = await _h2_details(caplog)
    finally:
        logging.getLogger().removeHandler(caplog.handler)
        setup_logging(get_settings().log_level)
    assert lines
    for secret in (KEY, PLACE, SESSION, "Kallaroo"):
        assert secret not in lines, secret
