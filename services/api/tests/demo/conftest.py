"""The demo runtime (app/demo) against the real API. The real API runs on the integration test
harness (Postgres + Redis, tests/integration/conftest.py); the demo runtime in this process."""

from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Any

import httpx
import pytest

from app.demo import runtime as demo_runtime
from app.demo.runtime import Runtime
from tests.integration.conftest import STAFF, api, auth, database, fake_llm, fixture_state  # noqa: F401 — shared fixtures

STAFF_TOKENS = "staff-manager:Morgan Manager:manager,staff-broker:Blake Broker:broker"


class DemoClient:
    """The demo runtime behind the same interface as the API's test client (httpx): requests are
    encoded by httpx exactly as for the API (JSON, multipart) and answered by Runtime.handle."""

    def __init__(self, rt: Runtime):
        self.rt = rt

    async def request(self, method: str, url: str, *, headers: dict[str, str] | None = None, **kw: Any) -> httpx.Response:
        req = httpx.Request(method, f"http://demo{url}", headers=headers, **kw)
        status, out_headers, body = self.rt.handle(method, url, dict(req.headers), req.read())
        return httpx.Response(status, headers=out_headers, content=body, request=req)

    async def get(self, url: str, **kw: Any) -> httpx.Response:
        return await self.request("GET", url, **kw)

    async def post(self, url: str, **kw: Any) -> httpx.Response:
        return await self.request("POST", url, **kw)

    async def put(self, url: str, **kw: Any) -> httpx.Response:
        return await self.request("PUT", url, **kw)

    async def delete(self, url: str, **kw: Any) -> httpx.Response:
        return await self.request("DELETE", url, **kw)


@pytest.fixture
def demo() -> DemoClient:
    from app.demo import routes  # noqa: F401 — registers the routes

    # The same pinned clock as the API under test (tests/conftest.py, app/core/clock.py).
    return DemoClient(Runtime(staff_tokens=STAFF_TOKENS, now=lambda: datetime.fromisoformat(os.environ["LUMIO_ENGINE_NOW"])))


@pytest.fixture
def demo_fake_llm(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """The integration harness's payslip stand-in (fake_llm), for the demo runtime: the same fixture
    payslip extractions, so verified income can be compared with the API's."""
    slips = fixture_state("strong")["payslips"]
    calls: list[str] = []

    def extract(data: bytes, file_name: str, media_type: str) -> dict[str, Any]:
        calls.append(file_name)
        p = json.loads(json.dumps(slips[(len(calls) - 1) % len(slips)]))
        return {k: p[k] for k in ("status", "fields", "confidence", "warnings", "missing")} | {"method": "test-double"}

    monkeypatch.setattr("app.demo.llm.extract_payslip", extract)
    return calls


def comparable(v: Any) -> Any:
    """A response body without the values that differ between any two runs (engine run time, ids, tokens)."""
    if isinstance(v, dict):
        return {k: comparable(x) for k, x in v.items() if k not in VOLATILE}
    if isinstance(v, list):
        return [comparable(x) for x in v]
    return v


VOLATILE = {"ranAt", "ms", "durationMs", "applicationId", "resumeToken", "devPartyToken", "devCode", "sessionToken", "expiresAt", "savedAt", "submittedAt", "decisionRecord"}


@pytest.fixture(autouse=True)
def _fresh_default_runtime():
    demo_runtime.reset()
    yield
    demo_runtime.reset()
