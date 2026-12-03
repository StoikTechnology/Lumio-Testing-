"""The in-browser demo runtime answers estimates with the same starting-rate illustrations as the API."""

from __future__ import annotations

import gzip
import json
from pathlib import Path

from app.demo import routes  # noqa: F401 — registers the routes
from app.demo.runtime import Runtime

FIX = Path(__file__).resolve().parents[4] / "contracts/fixtures/engine/journey"


def test_demo_estimate_shows_starting_rates():
    with gzip.open(FIX / "caravan.json.gz", "rt") as f:
        state = json.load(f)["state"]
    status, _, body = Runtime().handle("POST", "/v1/estimate", {}, json.dumps({"state": state}).encode())
    assert status == 200
    a = json.loads(body)
    assert a["marketLow"] is None and a["cards"] and all(c["lowestNote"] is None for c in a["cards"])
    assert all(x["weekly"] > 0 for x in a["live"]["lenders"])
