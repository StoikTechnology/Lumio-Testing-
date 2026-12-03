"""app/api/v1/staff.py: the routes the staff build's assessment console uses (assess, pricing
controls, quotes, the saved record) and the decision record. The credit-queue workflow, notes,
jobs and bank routes are not part of the demo."""

from __future__ import annotations

from typing import Any

from app.aion.mapping import SECTION_LABEL
from app.aion.schema import mask_pii
from app.core.errors import ApiError
from app.demo.http import Request, Response, route
from app.demo.routes.documents import doc_view
from app.demo.runtime import Runtime
from app.demo.store import Application, Quote
from app.engine.pricing.rate_policy import CONTROLS
from app.services import workflow_rules
from app.services.journey_core import customer_view


def _app(rt: Runtime, app_id: str) -> Application:
    app = rt.store.applications.get(app_id)
    if app is None:
        raise ApiError(404, "not_found", "No such application")
    return app


@route("GET", "/v1/staff/applications/{app_id}")
def application_detail(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    staff = rt.staff(req)
    app = _app(rt, app_id)
    assessment = rt.assess(rt.harden(app, app.state), rt.now())[0] if app.state is not None else None
    credit = rt.latest_credit(app.id)
    rt.audit(app.id, f"staff:{staff.name}", "application.viewed")
    events = [e for e in rt.store.audit if e.application_id == app.id][::-1][:200]
    records = [r for r in rt.store.records if r.application_id == app.id][::-1][:20]
    return {
        "applicationId": app.id,
        "status": app.status,
        "stateVersion": app.state_version,
        "currentScreen": app.current_screen,
        "submittedAt": app.submitted_at.isoformat() if app.submitted_at else None,
        "workflow": workflow_rules.workflow_view(app),
        "state": app.state,
        "assessment": assessment,
        "sections": [
            {
                "key": s.key,
                "label": SECTION_LABEL.get(s.key, s.key),
                "version": s.version,
                "schemaVersion": s.schema_version,
                "status": "saved",
                "savedAt": s.received_at.isoformat(),
                "data": s.data,
                "preview": mask_pii(s.data),
            }
            for s in sorted(app.sections.values(), key=lambda x: x.key)
        ],
        "parties": [
            {
                "ref": p.ref,
                "kind": p.kind,
                "status": p.status,
                "progress": p.progress,
                "summary": p.summary,
                "contact": p.contact,
                "expiresAt": p.token_expires_at.isoformat(),
                "completedAt": p.completed_at.isoformat() if p.completed_at else None,
                "sections": p.sections or [],
            }
            for p in app.parties.values()
        ],
        "documents": [doc_view(d) for d in rt.store.documents.values() if d.application_id == app.id],
        "credit": credit.report if credit else None,
        "bank": {"connected": app.bank_connected, "conduct": app.bank_conduct},
        "jobs": [],  # nothing runs in the background in the demo
        "audit": [{"at": e.at.isoformat(), "actor": e.actor, "action": e.action, "ref": e.ref, "result": e.result, "detail": e.detail} for e in events],
        "decisions": [
            {"id": r.id, "kind": r.kind, "stateVersion": r.state_version, "policyVersion": r.policy_version, "summary": r.summary, "createdAt": r.created_at.isoformat()}
            for r in records
        ],
    }


@route("GET", "/v1/staff/decisions/{record_id}")
def decision(rt: Runtime, req: Request, record_id: str) -> dict[str, Any]:
    rt.staff(req)
    r = next((x for x in rt.store.records if str(x.id) == record_id), None)
    if r is None:
        raise ApiError(404, "not_found", "No such decision record")
    return {
        "id": r.id,
        "applicationId": r.application_id,
        "kind": r.kind,
        "policyVersion": r.policy_version,
        "ratePolicyVersion": r.rate_policy_version,
        "inputHash": r.input_hash,
        "createdAt": r.created_at.isoformat(),
        "result": r.result,
    }


@route("POST", "/v1/staff/assess")
def assess(rt: Runtime, req: Request) -> Response:
    """Full Python assessment for any state (the console), plus exactly what the customer sees."""
    rt.staff(req)
    b = req.body
    app = _app(rt, b["applicationId"]) if b.get("applicationId") else None
    state = rt.harden(app, b["state"])
    if b.get("whatIf") is not None:
        state.update({k: v for k, v in b["whatIf"].items() if v is not None})
    result, ms, _, cached = rt.run(state, rt.now())
    out = {"durationMs": ms, "cached": cached, "assessment": result, "customer": customer_view(result, state)}
    return Response(200, out, {"X-Assessment-Cache": "hit" if cached else "miss"}, shaped=True)


@route("GET", "/v1/staff/pricing-controls")
def get_pricing(rt: Runtime, req: Request) -> dict[str, Any]:
    rt.staff(req)
    return {**rt.pricing_controls(), "limits": CONTROLS}


@route("PUT", "/v1/staff/pricing-controls")
def put_pricing(rt: Runtime, req: Request) -> dict[str, Any]:
    staff = rt.staff(req)
    staff.require("manager")
    b = req.body
    rt.store.pricing = {"brokerage": b["brokerage"], "rateFlex": b["rateFlex"], "brokerageLocked": b["brokerageLocked"], "rateFlexLocked": b["rateFlexLocked"]}
    rt.audit(None, f"staff:{staff.name}", "pricing.updated", detail=b)
    return rt.pricing_controls()


@route("POST", "/v1/staff/quotes", status=201)
def record_quote(rt: Runtime, req: Request) -> dict[str, Any]:
    staff = rt.staff(req)
    b = req.body
    q = Quote(rt.next_id(), b["key"], b["lender"], b["predicted"], b["actual"], b.get("grade"), b.get("applicationId"), staff.name)
    rt.store.quotes.append(q)
    return {"id": q.id}


@route("GET", "/v1/staff/quotes")
def quotes(rt: Runtime, req: Request) -> dict[str, Any]:
    rt.staff(req)
    rows = rt.store.quotes[::-1][:500]
    mae = sum(abs(q.actual - q.predicted) for q in rows) / len(rows) if rows else None
    return {
        "count": len(rows),
        "mae": mae,
        "items": [{"id": q.id, "key": q.key, "lender": q.lender, "predicted": q.predicted, "actual": q.actual, "grade": q.grade, "at": q.at.isoformat()} for q in rows],
    }
