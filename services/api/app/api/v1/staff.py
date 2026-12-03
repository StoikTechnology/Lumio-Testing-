"""Staff endpoints — the Aion (Anika workplace) workspace: credit queue, assignment,
stage workflow, internal notes and timeline, the assessment console, pricing controls,
rate calibration and background-job ops."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select

from app.aion.mapping import SECTION_LABEL
from app.aion.schema import mask_pii
from app.api.deps import Session, StaffDep
from app.api.schemas import staff as out
from app.api.schemas.documents import DocumentView
from app.api.v1.documents import doc_view
from app.core.clock import engine_now
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import open_sealed, seal
from app.db.models import Application, AssessmentRecord, AuditEvent, CreditReport, Document, Job, PricingControls, QuoteLog
from app.engine.pricing.rate_policy import CONTROLS
from app.services import identity, jobs, journey, llm_client, workflow
from app.services.audit import audit
from app.services.storage import storage

router = APIRouter(prefix="/v1/staff", tags=["staff"])


class PricingIn(BaseModel):
    brokerage: float = Field(ge=CONTROLS["brokerage"]["min"], le=CONTROLS["brokerage"]["max"])
    rateFlex: float = Field(ge=CONTROLS["rateFlex"]["min"], le=CONTROLS["rateFlex"]["max"])
    brokerageLocked: bool = False
    rateFlexLocked: bool = False


class QuoteIn(BaseModel):
    key: str = Field(max_length=160, description="prediction.key from the assessment (lender|product)")
    lender: str = Field(max_length=64)
    predicted: float = Field(gt=0, le=40)
    actual: float = Field(gt=0, le=40)
    grade: str | None = Field(default=None, max_length=4)
    applicationId: str | None = None


class BankIn(BaseModel):
    connected: bool
    conduct: str | None = Field(default=None, pattern="^(clean|dishonours|gambling)$")


class WhatIf(BaseModel):
    """Console what-ifs: simulated external data layered over the server's values for this run only
    (nothing is saved). Omitted fields keep the server's value."""

    bureauScore: int | None = Field(default=None, ge=0, le=1200, description="Equifax score (0–1200)")
    bankConnected: bool | None = None
    bankConduct: str | None = Field(default=None, pattern="^(clean|dishonours|gambling)$")
    payslips: list[dict[str, Any]] | None = Field(
        default=None, max_length=12, description="Payslip extractions (documents.extraction shape plus fileName / id)"
    )


class AssessIn(BaseModel):
    state: dict[str, Any] = Field(description="Journey state in wire format")
    applicationId: str | None = Field(default=None, max_length=32, description="Use this application's verified data")
    whatIf: WhatIf | None = None


Stage = Literal["new", "in_review", "more_info", "approved", "declined", "settled", "withdrawn"]


class AssignIn(BaseModel):
    assignee: str | None = Field(min_length=1, max_length=128, description="Staff member's name, or null to unassign")


class StageIn(BaseModel):
    stage: Stage
    reason: str | None = Field(default=None, max_length=1000, description="Why — recorded in the timeline")


class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


async def _app(session: Session, app_id: str) -> Application:
    app = await session.get(Application, app_id)
    if app is None:
        raise ApiError(404, "not_found", "No such application")
    return app


def _queue_item(a: Application) -> dict[str, Any]:
    return {
        "applicationId": a.id,
        "status": a.status,
        "stage": a.stage,
        "stageChangedAt": a.stage_changed_at.isoformat() if a.stage_changed_at else None,
        "assignee": a.assignee,
        "assignedAt": a.assigned_at.isoformat() if a.assigned_at else None,
        "loanUse": a.loan_use,
        "product": a.product,
        "selectedLenderId": a.selected_lender_id,
        "currentScreen": a.current_screen,
        "createdAt": a.created_at.isoformat(),
        "submittedAt": a.submitted_at.isoformat() if a.submitted_at else None,
        "updatedAt": a.updated_at.isoformat(),
        "assessment": a.assessment_summary,
        "creditBand": a.credit_score_band,
    }


@router.get("/applications", response_model=list[out.StaffQueueItem])
async def list_applications(
    staff: StaffDep,
    session: Session,
    response: Response,
    stage: Stage | None = None,
    status: str | None = None,
    assignee: str | None = Query(None, max_length=128, description="Exact staff name"),
    unassigned: bool = False,
    q: str | None = Query(None, max_length=100, description="Search application id, product, lender or assignee"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
) -> list[dict[str, Any]]:
    """The credit queue, newest first (submitted, else created). Total matches in the X-Total-Count header."""
    filters: list[Any] = []
    if stage:
        filters.append(Application.stage == stage)
    if status:
        filters.append(Application.status == status)
    if assignee:
        filters.append(Application.assignee == assignee)
    if unassigned:
        filters.append(Application.assignee.is_(None))
    if q and q.strip():
        like = f"%{q.strip()}%"
        filters.append(
            or_(
                Application.id.ilike(like),
                Application.product.ilike(like),
                Application.selected_lender_id.ilike(like),
                Application.assignee.ilike(like),
            )
        )
    total = (await session.execute(select(func.count()).select_from(Application).where(*filters))).scalar_one()
    newest = func.coalesce(Application.submitted_at, Application.created_at)
    rows = (
        await session.execute(
            select(Application).where(*filters).order_by(newest.desc(), Application.id.desc()).limit(limit).offset(offset)
        )
    ).scalars()
    response.headers["X-Total-Count"] = str(total)
    return [_queue_item(a) for a in rows]


@router.get("/applications/{app_id}", response_model=out.StaffApplicationDetail)
async def application_detail(app_id: str, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Everything the credit team needs: answers, live Python assessment, workflow, sections, parties, documents, jobs, audit."""
    app = await _app(session, app_id)
    state = open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else None
    assessment = None
    if state is not None:
        assessment, ms, _ = await journey.assess(await journey.harden(session, app, state), engine_now())
    credit = await journey.latest_credit(session, app.id)
    docs = (await session.execute(select(Document).where(Document.application_id == app.id).order_by(Document.created_at))).scalars().all()
    app_jobs = (await session.execute(select(Job).where(Job.application_id == app.id).order_by(Job.created_at.desc()))).scalars().all()
    events = (
        (await session.execute(select(AuditEvent).where(AuditEvent.application_id == app.id).order_by(AuditEvent.id.desc()).limit(200)))
        .scalars()
        .all()
    )
    records = (
        (
            await session.execute(
                select(AssessmentRecord).where(AssessmentRecord.application_id == app.id).order_by(AssessmentRecord.id.desc()).limit(20)
            )
        )
        .scalars()
        .all()
    )
    audit(session, app_id=app.id, actor=f"staff:{staff.name}", action="application.viewed")
    await session.commit()
    return {
        "applicationId": app.id,
        "status": app.status,
        "stateVersion": app.state_version,
        "currentScreen": app.current_screen,
        "submittedAt": app.submitted_at.isoformat() if app.submitted_at else None,
        "workflow": workflow.workflow_view(app),
        "state": state,
        "assessment": assessment,
        "sections": [
            {
                "key": s.key,
                "label": SECTION_LABEL.get(s.key, s.key),
                "version": s.version,
                "schemaVersion": s.schema_version,
                "status": "saved",
                "savedAt": s.received_at.isoformat() if s.received_at else None,
                "data": (data := open_sealed(s.data_sealed, aad=app.id)),
                "preview": mask_pii(data),
            }
            for s in sorted(app.sections, key=lambda x: x.key)
        ],
        "parties": [
            {
                "ref": p.ref,
                "kind": p.kind,
                "status": p.status,
                "progress": p.progress,
                "summary": p.summary,
                "contact": open_sealed(p.contact_sealed, aad=app.id),
                "expiresAt": p.token_expires_at.isoformat(),
                "completedAt": p.completed_at.isoformat() if p.completed_at else None,
                "sections": open_sealed(p.sections_sealed, aad=app.id) if p.sections_sealed else [],
            }
            for p in app.parties
        ],
        "documents": [doc_view(d) for d in docs],
        "credit": open_sealed(credit.report_sealed, aad=app.id) if credit else None,
        "bank": {"connected": app.bank_connected, "conduct": app.bank_conduct},
        "jobs": [jobs.view(j) for j in app_jobs],
        "audit": [
            {"at": e.at.isoformat(), "actor": e.actor, "action": e.action, "ref": e.ref, "result": e.result, "detail": e.detail}
            for e in events
        ],
        "decisions": [
            {
                "id": r.id,
                "kind": r.kind,
                "stateVersion": r.state_version,
                "policyVersion": r.policy_version,
                "summary": r.summary,
                "createdAt": r.created_at.isoformat(),
            }
            for r in records
        ],
    }


@router.get("/decisions/{record_id}", response_model=out.DecisionRecord)
async def decision(record_id: int, staff: StaffDep, session: Session) -> dict[str, Any]:
    """A stored engine result — kind 'submit' is the decision of record."""
    r = await session.get(AssessmentRecord, record_id)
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
        "result": open_sealed(r.result_sealed, aad=r.application_id),
    }


@router.post("/assess", response_model=out.StaffAssessResponse)
async def assess(body: AssessIn, staff: StaffDep, session: Session, response: Response) -> dict[str, Any]:
    """Full Python assessment for any state — the staff build's live assessment console. Uses the
    server pricing controls and quote log; with `applicationId`, that application's verified data;
    `whatIf` then overrides the simulated external data for this run only. `customer` is exactly what
    the customer would see for the same run."""
    app = await _app(session, body.applicationId) if body.applicationId else None
    state = await journey.harden(session, app, body.state)
    if body.whatIf is not None:
        state.update(body.whatIf.model_dump(exclude_none=True))
    r = await journey.run(state, engine_now(), ttl_s=get_settings().estimate_cache_ttl_s)
    response.headers["X-Assessment-Cache"] = "hit" if r.cached else "miss"
    return {"durationMs": r.ms, "cached": r.cached, "assessment": r.result, "customer": journey.customer_view(r.result, state)}


@router.get("/pricing-controls", response_model=out.PricingControlsWithLimits)
async def get_pricing(staff: StaffDep, session: Session) -> dict[str, Any]:
    return {**await journey.pricing_controls(session), "limits": CONTROLS}


@router.put("/pricing-controls", response_model=out.PricingControls)
async def put_pricing(body: PricingIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    staff.require("manager")
    row = await session.get(PricingControls, 1) or PricingControls(id=1)
    row.brokerage, row.rate_flex = body.brokerage, body.rateFlex
    row.brokerage_locked, row.rate_flex_locked, row.updated_by = body.brokerageLocked, body.rateFlexLocked, staff.name
    session.add(row)
    audit(session, app_id=None, actor=f"staff:{staff.name}", action="pricing.updated", detail=body.model_dump())
    await session.commit()
    return await journey.pricing_controls(session)


@router.post("/quotes", status_code=201, response_model=out.QuoteCreated)
async def record_quote(body: QuoteIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    q = QuoteLog(
        key=body.key,
        lender=body.lender,
        predicted=body.predicted,
        actual=body.actual,
        grade=body.grade,
        application_id=body.applicationId,
        recorded_by=staff.name,
    )
    session.add(q)
    await session.commit()
    return {"id": q.id}


@router.get("/quotes", response_model=out.QuoteLog)
async def quotes(staff: StaffDep, session: Session) -> dict[str, Any]:
    rows = (await session.execute(select(QuoteLog).order_by(QuoteLog.id.desc()).limit(500))).scalars().all()
    mae = sum(abs(q.actual - q.predicted) for q in rows) / len(rows) if rows else None
    return {
        "count": len(rows),
        "mae": mae,
        "items": [
            {
                "id": q.id,
                "key": q.key,
                "lender": q.lender,
                "predicted": q.predicted,
                "actual": q.actual,
                "grade": q.grade,
                "at": q.at.isoformat(),
            }
            for q in rows
        ],
    }


@router.post("/applications/{app_id}/bank", response_model=out.BankStatus)
async def set_bank(app_id: str, body: BankIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Verified bank data until an open-banking provider is connected."""
    app = await _app(session, app_id)
    app.bank_connected, app.bank_conduct = body.connected, body.conduct if body.connected else None
    audit(session, app_id=app.id, actor=f"staff:{staff.name}", action="bank.verified", result=body.conduct)
    await session.commit()
    return {"connected": app.bank_connected, "conduct": app.bank_conduct}


# ── credit-queue workflow ───────────────────────────────────────────────────
@router.post("/applications/{app_id}/assign", response_model=out.Workflow)
async def assign(app_id: str, body: AssignIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Assign the application to a staff member (null to unassign)."""
    app = await _app(session, app_id)
    out = workflow.assign(session, app, assignee=body.assignee, actor=f"staff:{staff.name}")
    await session.commit()
    return out


@router.post("/applications/{app_id}/stage", response_model=out.Workflow)
async def change_stage(app_id: str, body: StageIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Move the application through the credit queue. 409 for a transition the workflow doesn't allow;
    approved / declined / settled need the manager role (403)."""
    app = await _app(session, app_id)
    if body.stage == "approved" and staff.role in ("manager", "admin"):  # brokers get the workflow's 403 below
        # KYC / KYB must be complete before approval (a referral needs an admin, i.e. compliance).
        identity.approve_gate(app, open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else {}, staff.role)
    out = workflow.change_stage(session, app, to=body.stage, reason=body.reason, actor=f"staff:{staff.name}", role=staff.role)
    await session.commit()
    return out


@router.get("/applications/{app_id}/notes", response_model=list[out.Note])
async def list_notes(app_id: str, staff: StaffDep, session: Session) -> list[dict[str, Any]]:
    """Internal notes, newest first. Never shown to the customer."""
    app = await _app(session, app_id)
    return await workflow.notes(session, app.id)


@router.post("/applications/{app_id}/notes", status_code=201, response_model=out.Note)
async def add_note(app_id: str, body: NoteIn, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Add an internal note (author = the signed-in staff member)."""
    app = await _app(session, app_id)
    out = await workflow.add_note(session, app, author=staff.name, body=body.body, actor=f"staff:{staff.name}")
    await session.commit()
    return out


@router.get("/applications/{app_id}/timeline", response_model=list[out.TimelineEvent])
async def timeline(
    app_id: str,
    staff: StaffDep,
    session: Session,
    limit: int = Query(100, ge=1, le=500),
    before: int | None = Query(None, description="Page backwards: only events with an id below this"),
) -> list[dict[str, Any]]:
    """Audit events for the application, newest first (personal data masked)."""
    app = await _app(session, app_id)
    return await workflow.timeline(session, app.id, limit=limit, before=before)


# ── background jobs ─────────────────────────────────────────────────────────
@router.get("/jobs", response_model=out.JobsOverview)
async def list_jobs(
    staff: StaffDep,
    session: Session,
    status: Literal["pending", "done", "dead"] | None = None,
    kind: str | None = Query(None, max_length=32),
    applicationId: str | None = Query(None, max_length=32),
    limit: int = Query(50, ge=1, le=200),
) -> dict[str, Any]:
    """Job counts by status, and the newest jobs (filterable). Payloads are never returned."""
    counts = (await session.execute(select(Job.status, func.count()).group_by(Job.status))).all()
    q = select(Job)
    if status:
        q = q.where(Job.status == status)
    if kind:
        q = q.where(Job.kind == kind)
    if applicationId:
        q = q.where(Job.application_id == applicationId)
    rows = (await session.execute(q.order_by(Job.created_at.desc(), Job.id.desc()).limit(limit))).scalars().all()
    return {"counts": {s: n for s, n in counts}, "items": [jobs.view(j) for j in rows]}


@router.post("/jobs/{job_id}/retry", response_model=out.JobView)
async def retry_job(job_id: str, staff: StaffDep, session: Session) -> dict[str, Any]:
    """Re-queue a dead (or waiting) job to run now with a fresh attempt budget."""
    job = await session.get(Job, job_id)
    if job is None:
        raise ApiError(404, "not_found", "No such job")
    if job.status == "done":
        raise ApiError(409, "job_done", "This job has already completed")
    jobs.requeue(job)
    audit(session, app_id=job.application_id, actor=f"staff:{staff.name}", action="job.retry", ref=job.id, result=job.kind)
    await session.commit()
    return jobs.view(job)


@router.post("/documents/{doc_id}/extract", response_model=DocumentView)
async def re_extract(doc_id: str, staff: StaffDep, session: Session) -> dict[str, Any]:
    doc = await session.get(Document, doc_id)
    if doc is None:
        raise ApiError(404, "not_found", "No such document")
    data = await storage().get(doc.storage_key)
    try:
        x = await llm_client.extract_payslip(data, doc.file_name or "payslip", doc.content_type)
    except llm_client.LlmUnavailable as e:
        raise ApiError(503, "llm_unavailable", "The extraction service is unavailable right now") from e
    doc.extracted_sealed, doc.extraction_status = seal(x, aad=doc.application_id), x.get("status")
    audit(
        session,
        app_id=doc.application_id,
        actor=f"staff:{staff.name}",
        action="document.reextracted",
        ref=doc.id,
        result=doc.extraction_status,
    )
    await session.commit()
    return doc_view(doc)


@router.get("/credit-reports/{app_id}", response_model=list[dict[str, Any]])
async def credit_reports(app_id: str, staff: StaffDep, session: Session) -> list[dict[str, Any]]:
    rows = (
        (
            await session.execute(
                select(CreditReport).where(CreditReport.application_id == app_id).order_by(CreditReport.retrieved_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [open_sealed(r.report_sealed, aad=app_id) for r in rows]
