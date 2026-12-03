"""app/api/v1/collateral.py: digital currency security with the simulated provider (sample holdings,
fixed prices; no exchange, wallet or price service is contacted, and the response says so)."""

from __future__ import annotations

from typing import Any

from app.core.errors import ApiError
from app.demo.http import Request, route
from app.demo.runtime import Runtime
from app.demo.store import Application, utcnow
from app.engine import collateral as engine
from app.services import collateral_rules as rules


def _record(app: Application) -> dict[str, Any]:
    if app.collateral is None:
        app.collateral = {"connections": [], "pledges": {}, "declaration": None}
    return app.collateral


def _loan(app: Application, loan_type: Any, loan_amount: Any) -> tuple[Any, Any]:
    saved = app.state or {}
    lt = loan_type if loan_type is not None else saved.get("loanType") or app.product
    la = float(loan_amount) if loan_amount not in (None, "") else saved.get("loanAmount")
    return lt, la


def _view(app: Application, loan_type: Any = None, loan_amount: Any = None) -> dict[str, Any]:
    lt, la = _loan(app, loan_type, loan_amount)
    return rules.view(app.collateral, lt, la, utcnow(), simulated=True)


def _holdings(conn_id: str, raw: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return rules.holdings_from(conn_id, raw, rules.demo_prices(), utcnow().isoformat())


def _connection(rec: dict[str, Any], conn_id: str) -> dict[str, Any]:
    for c in rec["connections"]:
        if c["id"] == conn_id:
            return c
    raise ApiError(404, "connection_not_found", "We couldn't find that connection. Refresh the page and try again.")


@route("GET", "/v1/applications/{app_id}/collateral")
def get_collateral(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    return _view(app, req.query.get("loanType"), req.query.get("loanAmount"))


@route("POST", "/v1/applications/{app_id}/collateral/connections")
def connect(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    rules.check_can_change(app.status)
    rec = _record(app)
    p = rules.provider(str(b.get("provider") or ""))
    fields = rules.check_connect(rec, p, b)
    who = rules.applicant_names(app.state)
    now = utcnow().isoformat()
    conn: dict[str, Any] = {
        "id": rules.new_id("c"), "provider": p["id"], "method": p["method"], "status": "connected", "verified": True,
        "keyHint": rules.key_hint(fields), "network": fields.get("network"), "permissions": None,
        "connectedAt": now, "readAt": None, "holdings": [],
    }
    if p["method"] == "statement":
        doc = rt.store.documents.get(str(b["documentId"]))
        if doc is None or doc.application_id != app.id or doc.kind != "crypto_statement":
            raise ApiError(422, "statement_required", "Upload your statement, then try again.", {"field": "documentId"})
        conn.update(status="in_review", verified=False, documentId=doc.id, ownership=rules.ownership_for(p, None, who),
                    holdings=_holdings(conn["id"], rules.simulated_read(p, fields, who)["holdings"]))
    else:
        result = rules.simulated_read(p, fields, who)
        conn.update(permissions=result["permissions"], readAt=now, holdings=_holdings(conn["id"], result["holdings"]),
                    ownership=rules.ownership_for(p, result.get("holderName"), who))
    rec["connections"].append(conn)
    rt.audit(app.id, "applicant", "collateral.connected", result=conn["status"],
             detail={"provider": p["id"], "method": p["method"], "holdings": len(conn["holdings"]), "permissions": conn["permissions"],
                     "ownership": engine.ownership_status(conn)})
    return _view(app, b.get("loanType"), b.get("loanAmount"))


@route("POST", "/v1/applications/{app_id}/collateral/connections/{conn_id}/complete")
def complete(rt: Runtime, req: Request, app_id: str, conn_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    rules.check_can_change(app.status)
    _connection(_record(app), conn_id)
    raise ApiError(409, "not_pending", "This sign in has already finished. Refresh the page to see your holdings.")


@route("DELETE", "/v1/applications/{app_id}/collateral/connections/{conn_id}")
def disconnect(rt: Runtime, req: Request, app_id: str, conn_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    rules.check_can_change(app.status)
    rec = _record(app)
    conn = _connection(rec, conn_id)
    rec["connections"] = [c for c in rec["connections"] if c["id"] != conn_id]
    gone = {h["id"] for h in conn.get("holdings") or []}
    rec["pledges"] = {k: v for k, v in (rec.get("pledges") or {}).items() if k not in gone}
    rt.audit(app.id, "applicant", "collateral.disconnected", result=conn["provider"])
    return _view(app, req.query.get("loanType"), req.query.get("loanAmount"))


@route("PUT", "/v1/applications/{app_id}/collateral/pledge")
def pledge(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    rules.check_can_change(app.status)
    rec = _record(app)
    rec["pledges"] = engine.clean_pledges(rec, {p["holdingId"]: p["quantity"] for p in b["pledges"]})
    rec["declaration"] = {"accepted": True, "at": utcnow().isoformat(), "version": engine.POLICY["version"]} if b["declarationAccepted"] else None
    rt.audit(app.id, "applicant", "collateral.pledged", result="declared" if b["declarationAccepted"] else "draft", detail={"lines": len(rec["pledges"])})
    return _view(app, b.get("loanType"), b.get("loanAmount"))


@route("POST", "/v1/applications/{app_id}/collateral/connections/{conn_id}/ownership")
def prove(rt: Runtime, req: Request, app_id: str, conn_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    rules.check_can_change(app.status)
    conn = _connection(_record(app), conn_id)
    rules.check_can_prove(conn)
    doc = rt.store.documents.get(str(b.get("documentId") or ""))
    if doc is None or doc.application_id != app.id or doc.kind != "crypto_ownership":
        raise ApiError(422, "proof_required", "Upload a screenshot or statement that shows your name, then try again.", {"field": "documentId"})
    conn["ownership"] = rules.proof_uploaded(conn, doc.id, utcnow().isoformat())
    rt.audit(app.id, "applicant", "collateral.ownership_proof", result=conn["provider"])
    return _view(app, b.get("loanType"), b.get("loanAmount"))


@route("POST", "/v1/applications/{app_id}/collateral/refresh")
def refresh(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    rec = _record(app)
    at = utcnow().isoformat()
    for c in rec["connections"]:
        for h in c.get("holdings") or []:
            h["pricedAt"] = at
    return _view(app, b.get("loanType"), b.get("loanAmount"))


@route("POST", "/v1/staff/applications/{app_id}/collateral/connections/{conn_id}/verify")
def verify_statement(rt: Runtime, req: Request, app_id: str, conn_id: str) -> dict[str, Any]:
    staff = rt.staff(req)
    app = rt.store.applications.get(app_id)
    if app is None:
        raise ApiError(404, "application_not_found", "That application doesn't exist.")
    rec = _record(app)
    conn = _connection(rec, conn_id)
    if conn["method"] != "statement":
        raise ApiError(409, "not_a_statement", "Only statement connections are checked by staff.")
    raw = [{"asset": h["asset"], "quantity": float(h["quantity"])} for h in req.body["holdings"]]
    now = utcnow().isoformat()
    conn.update(status="connected", verified=True, readAt=now, checkedBy=staff.name, holdings=_holdings(conn["id"], raw),
                ownership=rules.staff_ownership(req.body.get("inApplicantName", True) is not False, req.body.get("holderName"), staff.name, now))
    rt.audit(app.id, f"staff:{staff.name}", "collateral.statement_checked", result=conn["provider"],
             detail={"holdings": len(conn["holdings"]), "ownership": engine.ownership_status(conn)})
    return _view(app)


@route("POST", "/v1/staff/applications/{app_id}/collateral/connections/{conn_id}/ownership")
def decide_ownership(rt: Runtime, req: Request, app_id: str, conn_id: str) -> dict[str, Any]:
    staff = rt.staff(req)
    app = rt.store.applications.get(app_id)
    if app is None:
        raise ApiError(404, "application_not_found", "That application doesn't exist.")
    conn = _connection(_record(app), conn_id)
    b = req.body
    conn["ownership"] = {**(conn.get("ownership") or {}), **rules.staff_ownership(bool(b["inApplicantName"]), b.get("holderName"), staff.name, utcnow().isoformat())}
    rt.audit(app.id, f"staff:{staff.name}", "collateral.ownership_checked", result=engine.ownership_status(conn))
    return _view(app)
