"""Digital currency security (docs/DIGITAL_COLLATERAL.md): connect read only accounts or wallets, show it's in
the applicant's name, pledge an amount, and the staff checks. The in-browser demo mirrors these routes
(app/demo/routes/collateral.py) with the simulated provider."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import ApplicantApp, Session, StaffDep, rate_limit
from app.core.errors import ApiError
from app.core.security import open_sealed
from app.db.models import Application, Document
from app.engine import collateral as engine
from app.services import collateral as store
from app.services import collateral_rules as rules
from app.services.audit import audit

router = APIRouter(tags=["collateral"])


class LoanContext(BaseModel):
    loanType: str | None = Field(None, max_length=32)
    loanAmount: float | None = Field(None, ge=0, le=100_000_000)


class ConnectIn(LoanContext):
    provider: str = Field(max_length=32)
    apiKey: str | None = Field(None, max_length=512)
    apiSecret: str | None = Field(None, max_length=512)
    address: str | None = Field(None, max_length=128)
    documentId: str | None = Field(None, max_length=64)


class PledgeLine(BaseModel):
    holdingId: str = Field(max_length=96)
    quantity: float = Field(ge=0)


class PledgeIn(LoanContext):
    pledges: list[PledgeLine] = Field(max_length=32)
    declarationAccepted: bool = False


class ProofIn(LoanContext):
    documentId: str = Field(max_length=64)


class StatementHolding(BaseModel):
    asset: str = Field(pattern="^(BTC|ETH)$")
    quantity: float = Field(gt=0)


class VerifyStatementIn(BaseModel):
    holdings: list[StatementHolding] = Field(min_length=1, max_length=8)
    inApplicantName: bool = True
    holderName: str | None = Field(None, max_length=160)


class OwnershipIn(BaseModel):
    inApplicantName: bool
    holderName: str | None = Field(None, max_length=160)


def _now() -> datetime:
    return datetime.now(UTC)


def _state(app: Application) -> dict[str, Any]:
    return open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else {}


def _view(app: Application, record: dict[str, Any], loan_type: Any = None, loan_amount: Any = None) -> dict[str, Any]:
    saved = _state(app)
    lt = loan_type if loan_type is not None else saved.get("loanType") or app.product
    la = loan_amount if loan_amount not in (None, "") else saved.get("loanAmount")
    out = rules.view(record, lt, la, _now(), simulated=store.simulated())
    if not store.simulated():
        live = store.live_providers()
        out["providers"] = [p for p in out.get("providers") or [] if p["id"] in live]
    return out


def _connection(record: dict[str, Any], conn_id: str) -> dict[str, Any]:
    for c in record["connections"]:
        if c["id"] == conn_id:
            return c
    raise ApiError(404, "connection_not_found", "We couldn't find that connection. Refresh the page and try again.")


async def _document(session: Session, app: Application, doc_id: str | None, kind: str) -> Document | None:
    doc = await session.get(Document, doc_id) if doc_id else None
    return doc if doc is not None and doc.application_id == app.id and doc.party_ref is None and doc.kind == kind else None


async def _holdings(conn_id: str, raw: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return rules.holdings_from(conn_id, raw, await store.prices(), _now().isoformat())


@router.get("/v1/applications/{app_id}/collateral")
async def get_collateral(app: ApplicantApp, loanType: str | None = None, loanAmount: float | None = None) -> dict[str, Any]:  # noqa: N803
    return _view(app, store.load(app), loanType, loanAmount)


@router.post("/v1/applications/{app_id}/collateral/connections", dependencies=[rate_limit("collateral", "rate_limit_journey")])
async def connect(app: ApplicantApp, body: ConnectIn, session: Session) -> dict[str, Any]:
    rules.check_can_change(app.status)
    record = store.load(app)
    p = rules.provider(body.provider)
    store.check_available(p)
    fields = rules.check_connect(record, p, body.model_dump(exclude_none=True))
    who = rules.applicant_names(_state(app))
    now = _now().isoformat()
    conn: dict[str, Any] = {
        "id": rules.new_id("c"), "provider": p["id"], "method": p["method"], "status": "connected", "verified": True,
        "keyHint": rules.key_hint(fields), "network": fields.get("network"), "permissions": None,
        "connectedAt": now, "readAt": None, "holdings": [],
    }
    if p["method"] == "statement":
        doc = await _document(session, app, body.documentId, "crypto_statement")
        if doc is None:
            raise ApiError(422, "statement_required", "Upload your statement, then try again.", {"field": "documentId"})
        # Staff read the statement and record the holdings (verify_statement); nothing is counted until then.
        sample = rules.simulated_read(p, fields, who)["holdings"] if store.simulated() else []
        conn.update(status="in_review", verified=False, documentId=doc.id, ownership=rules.ownership_for(p, None, who),
                    holdings=await _holdings(conn["id"], sample))
    else:
        result = await store.read(p, fields, who)
        conn.update(permissions=result["permissions"], readAt=now, holdings=await _holdings(conn["id"], result["holdings"]),
                    ownership=rules.ownership_for(p, result.get("holderName"), who))
    del fields  # the key and secret were used for this one read; they're never stored
    record["connections"].append(conn)
    store.save(app, record)
    audit(session, app_id=app.id, actor="applicant", action="collateral.connected", result=conn["status"],
          detail={"provider": p["id"], "method": p["method"], "holdings": len(conn["holdings"]), "permissions": conn["permissions"],
                  "ownership": engine.ownership_status(conn)})
    await session.commit()
    return _view(app, record, body.loanType, body.loanAmount)


@router.post("/v1/applications/{app_id}/collateral/connections/{conn_id}/complete")
async def complete(app: ApplicantApp, conn_id: str) -> dict[str, Any]:
    rules.check_can_change(app.status)
    _connection(store.load(app), conn_id)
    raise ApiError(409, "not_pending", "This sign in has already finished. Refresh the page to see your holdings.")


@router.delete("/v1/applications/{app_id}/collateral/connections/{conn_id}")
async def disconnect(app: ApplicantApp, conn_id: str, session: Session, loanType: str | None = None,  # noqa: N803
                     loanAmount: float | None = None) -> dict[str, Any]:  # noqa: N803
    rules.check_can_change(app.status)
    record = store.load(app)
    conn = _connection(record, conn_id)
    record["connections"] = [c for c in record["connections"] if c["id"] != conn_id]
    gone = {h["id"] for h in conn.get("holdings") or []}
    record["pledges"] = {k: v for k, v in (record.get("pledges") or {}).items() if k not in gone}
    store.save(app, record)
    audit(session, app_id=app.id, actor="applicant", action="collateral.disconnected", result=conn["provider"])
    await session.commit()
    return _view(app, record, loanType, loanAmount)


@router.put("/v1/applications/{app_id}/collateral/pledge")
async def pledge(app: ApplicantApp, body: PledgeIn, session: Session) -> dict[str, Any]:
    rules.check_can_change(app.status)
    record = store.load(app)
    record["pledges"] = engine.clean_pledges(record, {p.holdingId: p.quantity for p in body.pledges})
    record["declaration"] = {"accepted": True, "at": _now().isoformat(), "version": engine.POLICY["version"]} if body.declarationAccepted else None
    store.save(app, record)
    audit(session, app_id=app.id, actor="applicant", action="collateral.pledged", result="declared" if body.declarationAccepted else "draft",
          detail={"lines": len(record["pledges"])})
    await session.commit()
    return _view(app, record, body.loanType, body.loanAmount)


@router.post("/v1/applications/{app_id}/collateral/connections/{conn_id}/ownership")
async def prove(app: ApplicantApp, conn_id: str, body: ProofIn, session: Session) -> dict[str, Any]:
    rules.check_can_change(app.status)
    record = store.load(app)
    conn = _connection(record, conn_id)
    rules.check_can_prove(conn)
    doc = await _document(session, app, body.documentId, "crypto_ownership")
    if doc is None:
        raise ApiError(422, "proof_required", "Upload a screenshot or statement that shows your name, then try again.", {"field": "documentId"})
    conn["ownership"] = rules.proof_uploaded(conn, doc.id, _now().isoformat())
    store.save(app, record)
    audit(session, app_id=app.id, actor="applicant", action="collateral.ownership_proof", result=conn["provider"])
    await session.commit()
    return _view(app, record, body.loanType, body.loanAmount)


@router.post("/v1/applications/{app_id}/collateral/refresh", dependencies=[rate_limit("collateral", "rate_limit_journey")])
async def refresh(app: ApplicantApp, body: LoanContext, session: Session) -> dict[str, Any]:
    record = store.load(app)
    prices = await store.prices()
    at = _now().isoformat()
    for c in record["connections"]:
        raw = [{"asset": h["asset"], "quantity": float(h["quantity"])} for h in c.get("holdings") or []]
        c["holdings"] = rules.holdings_from(c["id"], raw, prices, at)
    store.save(app, record)
    await session.commit()
    return _view(app, record, body.loanType, body.loanAmount)


async def _staff_app(session: Session, app_id: str) -> Application:
    app = await session.get(Application, app_id)
    if app is None:
        raise ApiError(404, "application_not_found", "That application doesn't exist.")
    return app


@router.post("/v1/staff/applications/{app_id}/collateral/connections/{conn_id}/verify")
async def verify_statement(app_id: str, conn_id: str, body: VerifyStatementIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    app = await _staff_app(session, app_id)
    record = store.load(app)
    conn = _connection(record, conn_id)
    if conn["method"] != "statement":
        raise ApiError(409, "not_a_statement", "Only statement connections are checked by staff.")
    now = _now().isoformat()
    conn.update(status="connected", verified=True, readAt=now, checkedBy=staff.name,
                holdings=await _holdings(conn["id"], [h.model_dump() for h in body.holdings]),
                ownership=rules.staff_ownership(body.inApplicantName, body.holderName, staff.name, now))
    store.save(app, record)
    audit(session, app_id=app.id, actor=f"staff:{staff.name}", action="collateral.statement_checked", result=conn["provider"],
          detail={"holdings": len(conn["holdings"]), "ownership": engine.ownership_status(conn)})
    await session.commit()
    return _view(app, record)


@router.post("/v1/staff/applications/{app_id}/collateral/connections/{conn_id}/ownership")
async def decide_ownership(app_id: str, conn_id: str, body: OwnershipIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    app = await _staff_app(session, app_id)
    record = store.load(app)
    conn = _connection(record, conn_id)
    conn["ownership"] = {**(conn.get("ownership") or {}), **rules.staff_ownership(body.inApplicantName, body.holderName, staff.name, _now().isoformat())}
    store.save(app, record)
    audit(session, app_id=app.id, actor=f"staff:{staff.name}", action="collateral.ownership_checked", result=engine.ownership_status(conn))
    await session.commit()
    return _view(app, record)
