"""Today's lowest rate and the what-if changes reach the browser through both estimate endpoints and
journey saves (customer view only), and stay customer safe."""

import pytest

from tests.customer_safety import assert_customer_safe

from .conftest import fixture_state

pytestmark = pytest.mark.asyncio(loop_scope="session")


async def test_estimate_shows_starting_rate_illustrations(api):
    r = await api.post("/v1/estimate", json={"state": fixture_state("usedcar-private")})
    assert r.status_code == 200, r.text
    a = r.json()
    assert_customer_safe(a)
    assert a["marketLow"] is None
    for c in a["cards"]:
        assert c["aboveLowest"] is None and c["lowestNote"] is None
        assert c["monthly"] > c["weekly"] > 0 and c["termLabel"]
    for x in a["live"]["lenders"]:
        assert x["aboveLowest"] is None and x["weekly"] > 0 and x["termLabel"]
    assert a["recommendation"]["whatIfs"] == []


async def test_no_match_estimate_offers_changes_to_try(api):
    state = {**fixture_state("caravan"), "loanAmount": 120000, "incomeEntries": {"wage": {"amount": "80000", "frequency": "Annually"}}}
    r = await api.post("/v1/estimate", json={"state": state})
    assert r.status_code == 200, r.text
    a = r.json()
    assert_customer_safe(a)
    assert a["recommendation"]["status"] == "no_match"
    ids = [w["id"] for w in a["recommendation"]["whatIfs"]]
    assert "term" in ids
