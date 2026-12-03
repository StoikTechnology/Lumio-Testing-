"""Every API call the web app makes is answered by the demo runtime, and every demo route is a
route of the API contract (so its request checks and response shape come from openapi.json)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from app.demo import http, openapi, routes  # noqa: F401 — registers the routes
from app.demo.runtime import Runtime

ROOT = Path(__file__).resolve().parents[4]
WEB_API = ROOT / "apps/web/src/integrations"
# call<…>('METHOD', '/v1/…' or `/v1/…${…}`
CALL = re.compile(r"""call<[^>]*>\(\s*['"](GET|POST|PUT|DELETE)['"]\s*,\s*(['"`])(/v1/[^'"`]*)\2""")


def web_calls() -> list[tuple[str, str]]:
    out = []
    for f in sorted(WEB_API.rglob("*.ts")):
        for method, _, path in CALL.findall(f.read_text(encoding="utf-8")):
            out.append((method, re.sub(r"\$\{[^}]+\}", "x", path).split("?", 1)[0]))
    return sorted(set(out))


def test_the_web_client_calls_are_found():
    calls = web_calls()
    assert ("PUT", "/v1/applications/x/journey") in calls and ("POST", "/v1/staff/assess") in calls
    assert len(calls) >= 20


@pytest.mark.parametrize(("method", "path"), web_calls(), ids=lambda x: str(x))
def test_every_web_call_has_a_demo_route(method, path):
    r, _, _ = http.match(method, path)
    assert r is not None, f"{method} {path}: add a demo route in app/demo/routes (docs/DEMO.md)"


@pytest.mark.parametrize("r", http.ROUTES, ids=lambda r: f"{r.method} {r.template}")
def test_every_demo_route_is_in_the_api_contract(r):
    assert r.op is not None, f"{r.method} {r.template} isn't in contracts/api/openapi.json (make openapi)"
    assert str(r.status) in r.op["responses"], f"{r.method} {r.template}: the API answers {sorted(r.op['responses'])}"


def test_routes_are_unique():
    seen = [(r.method, r.template) for r in http.ROUTES]
    assert len(seen) == len(set(seen))


def test_the_runtime_never_raises():
    rt = Runtime()
    assert rt.handle("PUT", "/v1/applications/LUM_x/journey", {"Authorization": "Bearer x"}, b"{not json")[0] == 422
    assert rt.handle("PUT", "/v1/applications/LUM_x/journey", {"Authorization": "Bearer x"}, b"{}")[0] == 401  # access before the schema
    assert rt.handle("POST", "/v1/estimate", {}, b"{not json")[0] == 422
    assert rt.handle("GET", "/v1/estimate", {}, None)[0] == 405


def test_contract_operations_resolve():
    assert openapi.operation("PUT", "/v1/applications/{app_id}/journey") is not None
    assert openapi.response_schema(openapi.operation("POST", "/v1/estimate"), 200) is not None
