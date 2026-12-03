"""
Internal job queue (Postgres table `jobs`).

Work that must not block a request — or must survive a provider outage — is
written as a job in the same transaction as the change that needs it. The worker
(`python -m app.worker`, any number of replicas) claims due jobs with
FOR UPDATE SKIP LOCKED, runs each in its own transaction, retries failures with
exponential backoff and parks a job as `dead` after `max_attempts` (staff can
re-queue it: POST /v1/staff/jobs/{id}/retry).

Kinds:
  notify            party invite email + SMS, or a new portal code by SMS (app/services/notify.py)
  extract_document  payslip extraction that was unavailable at upload time
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import new_id, open_sealed, seal
from app.db.models import Document, Job
from app.services import llm_client, notify
from app.services.audit import audit
from app.services.storage import storage

log = logging.getLogger("lumio.jobs")

Handler = Callable[[AsyncSession, Job, dict[str, Any]], Awaitable[None]]


class JobFailed(Exception):
    """Raise from a handler to fail a job; retryable=False sends it straight to dead."""

    def __init__(self, message: str, *, retryable: bool = True):
        super().__init__(message)
        self.retryable = retryable


def _aad(job: Job) -> str:
    return job.application_id or ""


# ── waking the worker (AWS) ─────────────────────────────────────────────────
# On AWS the worker is a Lambda that runs when the jobs queue (SQS) has a message, and every few minutes
# for retries. The message carries no data (the job row is the record); it only says "work is due".
# It's sent after the transaction commits, so the worker never wakes before the job is visible.
_WAKE = "lumio.jobs.wake"


@event.listens_for(Session, "after_commit")
def _wake_after_commit(session: Session) -> None:
    if not session.info.pop(_WAKE, False):
        return
    url = get_settings().jobs_queue_url
    if not url:
        return
    try:
        _sqs().send_message(QueueUrl=url, MessageBody='{"wake":true}')
    except Exception:  # noqa: BLE001 — the scheduled sweep still runs the job within minutes
        log.warning("couldn't wake the job worker; the scheduled sweep will run the job")


_sqs_client: Any = None


def _sqs() -> Any:
    global _sqs_client
    if _sqs_client is None:
        import boto3

        _sqs_client = boto3.client("sqs", region_name=get_settings().aws_region)
    return _sqs_client


def enqueue(
    session: AsyncSession,
    kind: str,
    payload: dict[str, Any],
    *,
    app_id: str | None = None,
    ref: str | None = None,
    delay: timedelta | None = None,
) -> Job:
    """Add a job in the caller's transaction (it runs only if that transaction commits)."""
    if kind not in HANDLERS:
        raise ValueError(f"Unknown job kind {kind!r}")
    job = Job(
        id=new_id("job"),
        kind=kind,
        application_id=app_id,
        ref=ref,
        payload_sealed=seal(payload, aad=app_id or ""),
        status="pending",
        attempts=0,
        max_attempts=get_settings().jobs_max_attempts,
        next_at=datetime.now(UTC) + (delay or timedelta(0)),
    )
    session.add(job)
    session.sync_session.info[_WAKE] = True
    return job


def backoff(attempt: int) -> timedelta:
    """1 s, 4 s, 16 s, 64 s … capped at 15 minutes."""
    return timedelta(seconds=min(15 * 60, 4 ** (attempt - 1)))


def requeue(job: Job) -> None:
    """Make a pending or dead job due now with a fresh attempt budget."""
    job.status, job.attempts, job.next_at, job.last_error, job.done_at = "pending", 0, datetime.now(UTC), None, None


def view(job: Job) -> dict[str, Any]:
    """Operational view of a job — never the payload (it may hold contact details or codes)."""
    return {
        "id": job.id,
        "kind": job.kind,
        "applicationId": job.application_id,
        "ref": job.ref,
        "status": job.status,
        "attempts": job.attempts,
        "maxAttempts": job.max_attempts,
        "nextAt": job.next_at.isoformat() if job.next_at else None,
        "error": job.last_error,
        "createdAt": job.created_at.isoformat() if job.created_at else None,
        "doneAt": job.done_at.isoformat() if job.done_at else None,
    }


# ── handlers ────────────────────────────────────────────────────────────────
async def _notify(session: AsyncSession, job: Job, p: dict[str, Any]) -> None:
    if p.get("template") == "party_code":
        try:
            await notify.send_party_code(mobile=p.get("mobile"), code=p["code"])
        except notify.NotifyUnavailable as e:
            raise JobFailed(str(e), retryable=False) from e
        job.payload_sealed = seal({"template": p["template"], "sent": True}, aad=_aad(job))
        audit(session, app_id=job.application_id, actor="worker", action="party.code_sent", ref=job.ref)
        return
    if p.get("template") != "party_invite":
        raise JobFailed(f"Unknown notification template {p.get('template')!r}", retryable=False)
    try:
        await notify.send_party_invite(
            name=p.get("name"), email=p.get("email"), mobile=p.get("mobile"), link=p["link"], code=p["code"], kind=p["kind"]
        )
    except NotImplementedError as e:  # no provider configured — retrying won't help
        raise JobFailed(str(e), retryable=False) from e
    # The link token and one-time code have been sent; don't keep them at rest any longer.
    job.payload_sealed = seal({"template": p["template"], "sent": True}, aad=_aad(job))
    audit(session, app_id=job.application_id, actor="worker", action="party.invite_sent", ref=job.ref, result=p["kind"])


async def _extract_document(session: AsyncSession, job: Job, p: dict[str, Any]) -> None:
    doc = await session.get(Document, p["documentId"])
    if doc is None or doc.extraction_status != "pending":
        return  # removed, or already extracted (e.g. a staff re-extract) — nothing to do
    data = await storage().get(doc.storage_key)
    try:
        x = await llm_client.extract_payslip(data, doc.file_name or "payslip", doc.content_type)
    except llm_client.LlmUnavailable as e:
        raise JobFailed(f"LLM service unavailable: {e}") from e
    doc.extracted_sealed, doc.extraction_status = seal(x, aad=doc.application_id), x.get("status")
    audit(session, app_id=doc.application_id, actor="worker", action="document.extracted", ref=doc.id, result=doc.extraction_status)


HANDLERS: dict[str, Handler] = {"notify": _notify, "extract_document": _extract_document}


# ── worker ──────────────────────────────────────────────────────────────────
async def run_one(sessions: async_sessionmaker[AsyncSession]) -> bool:
    """Claim and run one due job in its own transaction. Returns False when nothing is due."""
    async with sessions() as session, session.begin():
        job = (
            await session.execute(
                select(Job)
                .where(Job.status == "pending", Job.next_at <= datetime.now(UTC))
                .order_by(Job.next_at, Job.created_at)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
        ).scalar_one_or_none()
        if job is None:
            return False
        handler = HANDLERS.get(job.kind)
        try:
            if handler is None:
                raise JobFailed(f"Unknown job kind {job.kind!r}", retryable=False)
            async with session.begin_nested():  # a failing handler's writes are rolled back, the bookkeeping below is kept
                await handler(session, job, open_sealed(job.payload_sealed, aad=_aad(job)))
            job.status, job.done_at, job.last_error = "done", datetime.now(UTC), None
        except Exception as e:  # noqa: BLE001 — every failure is recorded on the job
            await session.refresh(job)  # the savepoint rollback may have expired it
            job.attempts += 1
            retryable = getattr(e, "retryable", True)
            dead = not retryable or job.attempts >= job.max_attempts
            job.status = "dead" if dead else "pending"
            job.next_at = datetime.now(UTC) + backoff(job.attempts)
            job.last_error = f"{type(e).__name__}: {e}"[:2000]
            if dead:
                audit(
                    session,
                    app_id=job.application_id,
                    actor="worker",
                    action=f"job.{job.kind}",
                    ref=job.id,
                    result="dead",
                    detail={"attempts": job.attempts, "error": str(e)[:300]},
                )
            log.warning("job %s %s attempt %s failed: %s", job.kind, job.id, job.attempts, e)
        return True


async def drain_once(sessions: async_sessionmaker[AsyncSession], limit: int | None = None) -> int:
    """Run up to `limit` (default JOBS_BATCH) due jobs. Returns the number attempted."""
    n = 0
    for _ in range(limit or get_settings().jobs_batch):
        if not await run_one(sessions):
            break
        n += 1
    return n
