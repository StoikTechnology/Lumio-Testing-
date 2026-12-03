"""app/api/v1/applications.py: create, status, journey save / resume, credit check, submit, Anika."""

from __future__ import annotations

import secrets
from typing import Any

from app.aion.mapping import SECTION_LABEL
from app.core.digest import sha256
from app.demo import llm
from app.demo.http import Request, route
from app.demo.runtime import Runtime, new_id
from app.demo.store import Application
from app.services import journey_core


@route("POST", "/v1/applications", status=201)
def create_application(rt: Runtime, req: Request) -> dict[str, Any]:
    body = req.body
    token = secrets.token_urlsafe(32)
    app = Application(new_id("LUM"), sha256(token), channel=body["channel"], loan_use=body.get("loanUse"), product=body.get("product"))
    rt.store.applications[app.id] = app
    rt.audit(app.id, "applicant", "application.created", detail={"channel": body["channel"]})
    return {"applicationId": app.id, "resumeToken": token}


@route("GET", "/v1/applications/{app_id}")
def get_status(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    return {
        "applicationId": app.id,
        "status": app.status,
        "stateVersion": app.state_version,
        "currentScreen": app.current_screen,
        "submittedAt": app.submitted_at.isoformat() if app.submitted_at else None,
        "credit": {"scoreBand": app.credit_score_band} if app.credit_score_band else None,
        "sections": {
            s.key: {"label": SECTION_LABEL.get(s.key, s.key), "version": s.version, "status": "saved", "savedAt": s.received_at.isoformat()}
            for s in app.sections.values()
        },
        "parties": [{"ref": p.ref, "kind": p.kind, "status": p.status, "progress": p.progress} for p in app.parties.values()],
    }


@route("GET", "/v1/applications/{app_id}/journey")
def get_journey(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    return {"stateVersion": app.state_version, "currentScreen": app.current_screen, "state": app.state}


@route("PUT", "/v1/applications/{app_id}/journey")
def save_journey(rt: Runtime, req: Request, app_id: str) -> Any:
    app = rt.applicant_app(req, app_id)
    key = req.header("idempotency-key")
    if (r := rt.replay(app.id, key)) is not None:
        return r
    out = rt.save_journey(app, req.body["screen"], req.body["state"], rt.now(), req.body.get("stateVersion"))
    return rt.remember(app.id, key, 200, out)


@route("POST", "/v1/applications/{app_id}/credit-check")
def credit_check(rt: Runtime, req: Request, app_id: str) -> Any:
    app = rt.applicant_app(req, app_id)
    key = req.header("idempotency-key")
    if (r := rt.replay(app.id, key)) is not None:
        return r
    return rt.remember(app.id, key, 200, rt.maybe_credit_check(app, force=True))


@route("POST", "/v1/applications/{app_id}/submit", status=202)
def submit(rt: Runtime, req: Request, app_id: str) -> Any:
    app = rt.applicant_app(req, app_id)
    key = req.header("idempotency-key")
    if (r := rt.replay(app.id, key)) is not None:
        return r
    return rt.remember(app.id, key, 202, rt.submit(app, rt.now(), (req.body or {}).get("selectedLenderId")))


@route("GET", "/v1/applications/{app_id}/anika/{topic}", exclude_unset=True)
def anika(rt: Runtime, req: Request, app_id: str, topic: str) -> dict[str, Any]:
    """Anika's explanation: the LLM service's template (the demo has no model)."""
    app = rt.applicant_app(req, app_id)
    journey_core.check_anika_topic(topic, app.state is not None)
    assert app.state is not None
    a, _, _ = rt.assess(rt.harden(app, app.state), rt.now())
    return llm.explain(topic, journey_core.anika_facts(journey_core.customer_view(a)))
