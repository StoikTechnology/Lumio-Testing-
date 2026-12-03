"""A customer's request for a broker review (Anika's no match panel) reaches the staff workspace."""

import gzip
import json
from datetime import UTC, datetime
from pathlib import Path

from app.aion.mapping import build_section
from app.engine.assess import run_assessment

FIXTURES = Path(__file__).resolve().parents[4] / "contracts/fixtures/engine/journey"
NOW = datetime(2026, 10, 19, tzinfo=UTC)


def _state() -> dict:
    case = json.loads(gzip.decompress(next(FIXTURES.glob("*.json.gz")).read_bytes()))
    return case.get("state") or case.get("input") or case


def test_review_request_is_recorded_in_the_assessment_section():
    state = _state()
    a = run_assessment(state, NOW.replace(tzinfo=None))
    assert build_section("assessment", state, a, NOW)["data"].get("brokerReviewRequested") is None
    state = {**state, "reviewRequested": {"at": "2026-10-19T01:00:00Z", "screen": "lenders", "reason": "no_match"}}
    assert build_section("assessment", state, a, NOW)["data"]["brokerReviewRequested"] == {
        "at": "2026-10-19T01:00:00Z", "screen": "lenders", "reason": "no_match"
    }
