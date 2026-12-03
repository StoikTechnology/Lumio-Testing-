"""app/api/v1/estimate.py: live estimates (the customer view of the engines)."""

from __future__ import annotations

from typing import Any

from app.demo.http import Request, Response, route
from app.demo.runtime import Runtime

CACHE_HEADER = "X-Assessment-Cache"


def _estimate(rt: Runtime, state: dict[str, Any]) -> Response:
    view, cached = rt.estimate_view(state, rt.now())
    return Response(200, view, {CACHE_HEADER: "hit" if cached else "miss"}, shaped=True)


@route("POST", "/v1/estimate")
def estimate(rt: Runtime, req: Request) -> Response:
    """Anonymous estimate from the answers alone (nothing verified yet)."""
    return _estimate(rt, rt.harden(None, req.body["state"]))


@route("POST", "/v1/applications/{app_id}/estimate")
def application_estimate(rt: Runtime, req: Request, app_id: str) -> Response:
    """Live estimate for the application's current (unsaved) answers, with its verified data."""
    app = rt.applicant_app(req, app_id)
    return _estimate(rt, rt.harden(app, req.body["state"]))
