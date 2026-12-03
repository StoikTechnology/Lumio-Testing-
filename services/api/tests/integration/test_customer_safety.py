"""Review fixes, end to end through the API:

  * the customer view never carries internal credit policy — every frozen journey fixture, through
    both estimate endpoints (the application one with a real credit file on record);
  * ABN facts are verified by the server, never taken from the browser (forged registration dates,
    unverified ABNs, the live ABR client with a mocked transport and its Redis cache);
  * one applicant director only;
  * live estimates cache only the (sealed) customer projection;
  * the rate-limit bucket ignores a spoofed X-Forwarded-For.
"""

import copy
import gzip
import json

import httpx
import pytest

from app.core import cache
from app.core.config import get_settings
from app.core.security import new_id, open_sealed, seal
from app.db.models import CreditReport
from app.db.session import sessions
from app.services import abr
from tests.customer_safety import assert_customer_safe

from .conftest import FIX, STAFF, auth, fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")

ALL = sorted(p.name.removesuffix(".json.gz") for p in FIX.glob("*.json.gz"))


def _state(name: str) -> dict:
    with gzip.open(FIX / f"{name}.json.gz", "rt") as f:
        return json.load(f)["state"]


async def _application(api) -> tuple[str, str]:
    r = await api.post("/v1/applications", json={"loanUse": "personal", "product": "personal"})
    assert r.status_code == 201, r.text
    return r.json()["applicationId"], r.json()["resumeToken"]


async def _credit_file(app_id: str, score: int = 610) -> None:
    """A credit file on record, as after the customer's consent (its score drives the rate build-up)."""
    report = {"score": score, "bureau": "equifax", "scoreBand": "Fair", "enquiryType": "soft"}
    async with sessions()() as s, s.begin():
        s.add(CreditReport(id=new_id("cr"), application_id=app_id, bureau="equifax", enquiry_type="soft", score_band="Fair",
                           report_ref=new_id("ref"), report_sealed=seal(report, aad=app_id)))  # fmt: skip


async def test_no_internal_policy_through_either_estimate_endpoint_for_any_fixture(api, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_estimate", 10_000)
    app_id, token = await _application(api)
    await _credit_file(app_id)
    for name in ALL:
        state = _state(name)
        anon = await api.post("/v1/estimate", json={"state": state})
        assert anon.status_code == 200, f"{name}: {anon.text}"
        assert_customer_safe(anon.json(), f"/v1/estimate {name}")
        scoped = await api.post(f"/v1/applications/{app_id}/estimate", headers=auth(token), json={"state": state})
        assert scoped.status_code == 200, f"{name}: {scoped.text}"
        assert_customer_safe(scoped.json(), f"/v1/applications/{{id}}/estimate {name}")


async def test_credit_file_drives_pricing_but_never_reaches_the_customer(api):
    app_id, token = await _application(api)
    await _credit_file(app_id, 560)
    state = fixture_state("low-score")
    staff = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": state, "applicationId": app_id})).json()
    assert "rate drivers" in staff["assessment"]["cards"][0]["anikaMessage"], "the staff card still explains the rate build-up"
    assert staff["assessment"]["profile"]["bureau"]["score"] == 560
    a = (await api.post(f"/v1/applications/{app_id}/estimate", headers=auth(token), json={"state": state})).json()
    assert a["cards"] and a["cards"][0]["anikaMessage"].startswith("This illustration uses the lender")
    assert_customer_safe(a)


# ── ABN verification ────────────────────────────────────────────────────────
def _b0(a: dict) -> dict:
    return next(r for r in a["results"][0]["rules"] if r["id"] == "b-abn")


async def test_forged_abn_registration_date_does_not_change_the_outcome(api):
    honest = fixture_state("biz-equipment-new-abn")  # demo ABN registered Nov 2024 → new venture
    forged = copy.deepcopy(honest)
    forged["business"].update(abnRegisteredFrom="2005-01-01", gstRegisteredFrom="2005-02-01", abnStatus="Active", lookupSource="abr")
    a = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": honest})).json()["assessment"]
    b = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": forged})).json()["assessment"]
    assert a["business"]["profile"]["abnMonths"] == b["business"]["profile"]["abnMonths"] < 24
    assert b["business"]["profile"]["lookupSource"] == "demo"
    assert a["recommendation"] == b["recommendation"] and a["cards"] == b["cards"]
    age = next(r for r in b["results"][0]["rules"] if r["id"] == "b-abnage")
    assert age["result"] == "review", "the new-venture check still applies"


async def test_unverified_abn_is_a_pending_condition_not_active(api):
    s = fixture_state("biz-van")
    # A checksum-valid ABN that is not in the (development) demo register, entered manually.
    s["business"].update(abn="51824753556", entityName="MANUAL TRADING PTY LTD", lookupSource="manual",
                         abnStatus="Active", abnRegisteredFrom="2001-01-01", gstRegistered=True, gstRegisteredFrom="2001-01-01")  # fmt: skip
    r = await api.post("/v1/staff/assess", headers=STAFF, json={"state": s})
    assert r.status_code == 200, r.text
    a = r.json()["assessment"]
    p = a["business"]["profile"]
    assert p["lookupSource"] == "unverified" and p["lookedUp"] is False
    assert p["abnMonths"] is None and p["abnStatus"] == "" and p["gstRegistered"] is False
    assert p["entityName"] == "MANUAL TRADING PTY LTD", "the customer's declared name is kept"
    rule = _b0(a)
    assert rule["result"] == "pending" and rule["actual"] == "Not verified on the ABR"
    customer = r.json()["customer"]
    assert customer["business"]["profile"]["lookedUp"] is False and customer["business"]["svc"]["docPath"]["id"] == "full"
    assert_customer_safe(customer)


async def test_abr_lookup_with_mocked_transport_and_redis_cache(api, monkeypatch):
    monkeypatch.setattr(get_settings(), "abr_guid", "test-guid")
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.url.host == "abr.business.gov.au" and request.url.params["guid"] == "test-guid"
        body = {"Abn": "51824753556", "AbnStatus": "Active", "AbnStatusEffectiveFrom": "2012-03-01", "Acn": "824753556",
                "EntityName": "REAL REGISTER PTY LTD", "EntityTypeName": "Australian Private Company", "Gst": "2012-04-01",
                "Message": ""}  # fmt: skip
        return httpx.Response(200, text=f"callback({json.dumps(body)})")

    transport = httpx.MockTransport(handler)
    facts = await abr.verify("51 824 753 556", transport=transport)
    assert facts == {"abn": "51824753556", "entityName": "REAL REGISTER PTY LTD", "entityType": "Australian Private Company",
                     "acn": "824753556", "abnStatus": "Active", "abnRegisteredFrom": "2012-03-01", "gstRegistered": True,
                     "gstRegisteredFrom": "2012-04-01", "lookupSource": "abr"}  # fmt: skip
    # cached (sealed) for 24 h: no second call
    assert await abr.verify("51824753556", transport=transport) == facts and len(calls) == 1
    raw = await cache.get_json("abr:51824753556")
    assert isinstance(raw, str) and "REAL REGISTER" not in raw
    assert 0 < await cache.redis().ttl("abr:51824753556") <= 24 * 3600

    # through harden: the register overwrites the browser's facts (cache hit, no transport needed)
    s = fixture_state("biz-van")
    s["business"].update(abn="51824753556", entityName="Whatever I typed", abnRegisteredFrom="1990-01-01", lookupSource="manual")
    a = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": s})).json()["assessment"]
    p = a["business"]["profile"]
    assert p["entityName"] == "REAL REGISTER PTY LTD" and p["lookupSource"] == "abr" and p["lookedUp"] is True
    assert _b0(a)["result"] == "pass" and _b0(a)["actual"] == "Active · abr"

    # not on the register / ABR down → unverified (failures cached only briefly)
    gone = httpx.MockTransport(lambda r: httpx.Response(200, text='callback({"Abn":"","Message":"Search text is not a valid ABN"})'))
    assert await abr.verify("83914571673", transport=gone) is None

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timed out", request=request)

    assert await abr.verify("53004085616", transport=httpx.MockTransport(down)) is None
    assert open_sealed(await cache.get_json("abr:53004085616"), aad="abr:53004085616")["failed"] is True
    assert await cache.redis().ttl("abr:53004085616") <= abr.FAILURE_TTL_S


async def test_no_guid_outside_development_never_uses_the_demo_register(monkeypatch):
    monkeypatch.setattr(get_settings(), "abr_guid", "")
    assert (await abr.verify("10612345678"))["lookupSource"] == "demo"
    monkeypatch.setattr(get_settings(), "environment", "production")
    assert await abr.verify("10612345678") is None


async def test_jsonp_parsing():
    assert abr.parse_jsonp('callback({"Abn": "1"})') == {"Abn": "1"}
    assert abr.parse_jsonp(' cb123( {"a": [1, 2]} );') == {"a": [1, 2]}
    assert abr.parse_jsonp('{"plain": true}') == {"plain": True}


# ── one applicant director ──────────────────────────────────────────────────
async def test_only_one_director_can_be_the_applicant(api):
    s = fixture_state("biz-director-pending")
    s["completedScreens"] = list(range(40))  # the applicant's own profile is complete
    for d in s["directors"]:
        d["isApplicant"] = True  # the browser claims the co-director is "the applicant" too
    me = s["directors"][0]["name"].split(" ")
    s.update(firstName=me[0], lastName=me[-1])
    a = (await api.post("/v1/staff/assess", headers=STAFF, json={"state": s})).json()["assessment"]
    ds = a["business"]["profile"]["directors"]
    assert [d["isApplicant"] for d in ds] == [True, False]
    assert ds[0]["status"] == "completed" and ds[1]["status"] != "completed", "the co-director completes their own profile"
    assert a["business"]["profile"]["profilesComplete"] < a["business"]["profile"]["profilesRequired"]


# ── caching ─────────────────────────────────────────────────────────────────
async def test_estimates_cache_only_the_sealed_customer_view(api):
    r = await api.post("/v1/estimate", json={"state": fixture_state("strong")})
    assert r.headers["X-Assessment-Cache"] == "miss"
    keys = [k.decode() async for k in cache.redis().scan_iter("*")]
    assert not [k for k in keys if k.startswith("assess:")], "no full assessment cached for an estimate"
    [key] = [k for k in keys if k.startswith("estimate:")]
    raw = await cache.get_json(key)
    assert isinstance(raw, str) and raw.startswith("v2.") and "Wisr" not in raw
    assert open_sealed(raw, aad=key) == r.json()
    again = await api.post("/v1/estimate", json={"state": fixture_state("strong")})
    assert again.headers["X-Assessment-Cache"] == "hit" and again.json() == r.json()

    await api.post("/v1/staff/assess", headers=STAFF, json={"state": fixture_state("strong")})
    staff_keys = [k.decode() async for k in cache.redis().scan_iter("assess:*")]
    assert staff_keys
    for k in staff_keys:
        assert (await cache.get_json(k)).startswith("v2."), "full assessments are sealed"


# ── rate limit bucket ───────────────────────────────────────────────────────
async def test_spoofed_forwarded_for_does_not_change_the_rate_limit_bucket(api, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_estimate", 2)
    s = fixture_state("caravan")
    codes = [
        (await api.post("/v1/estimate", headers={"X-Forwarded-For": f"203.0.113.{i}"}, json={"state": s})).status_code for i in range(3)
    ]
    assert codes == [200, 200, 429]
    r = await api.post("/v1/estimate", headers={"X-Forwarded-For": "198.51.100.7"}, json={"state": s})
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0


async def test_estimate_rate_limit_default_allows_fast_typing():
    from app.core.config import Settings

    assert Settings().rate_limit_estimate >= 300
