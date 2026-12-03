"""
Credit-queue workflow for the Aion (Anika workplace) staff workspace.

`Application.status` is the customer-facing lifecycle (draft · submitted · withdrawn).
`Application.stage` is the credit team's queue, set to `new` on submit:

    new → in_review ⇄ more_info
          in_review → approved | declined
          approved  → settled
    any non-final stage → withdrawn          (final: declined · settled · withdrawn)

Brokers may move applications into review / more-info (and withdraw them);
approved, declined and settled need the `manager` or `admin` role. Every action
writes an audit event (who, when, from → to, reason).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.core.security import open_sealed, seal
from app.db.models import Application, ApplicationNote, AuditEvent
from app.services.audit import audit
from app.services.workflow_rules import FINAL, MANAGER_STAGES, STAGES, TRANSITIONS, enter_queue, workflow_view

__all__ = ["FINAL", "MANAGER_STAGES", "STAGES", "TRANSITIONS", "add_note", "assign", "change_stage", "enter_queue", "notes", "timeline", "workflow_view"]

def change_stage(session: AsyncSession, app: Application, *, to: str, reason: str | None, actor: str, role: str) -> dict[str, Any]:
    if to not in STAGES:
        raise ApiError(422, "invalid_stage", f"Unknown stage {to!r}")
    if app.stage is None:
        raise ApiError(409, "not_submitted", "The application hasn't been submitted yet")
    if to not in TRANSITIONS[app.stage]:
        raise ApiError(
            409,
            "invalid_transition",
            f"Can't move an application from {app.stage} to {to}",
            {"from": app.stage, "to": to, "allowed": sorted(TRANSITIONS[app.stage])},
        )
    if to in MANAGER_STAGES and role not in ("manager", "admin"):
        raise ApiError(403, "forbidden", f"Moving an application to {to} requires role: manager")
    frm, now = app.stage, datetime.now(UTC)
    app.stage, app.stage_changed_at = to, now
    if to == "withdrawn":
        app.status = "withdrawn"
    audit(
        session,
        app_id=app.id,
        actor=actor,
        action="stage.changed",
        ref=frm,
        result=to,
        detail={"from": frm, "to": to, "reason": reason},
    )
    return workflow_view(app)


def assign(session: AsyncSession, app: Application, *, assignee: str | None, actor: str) -> dict[str, Any]:
    prev = app.assignee
    app.assignee = assignee
    app.assigned_at = datetime.now(UTC) if assignee else None
    audit(
        session,
        app_id=app.id,
        actor=actor,
        action="application.assigned" if assignee else "application.unassigned",
        result=assignee,
        detail={"from": prev, "to": assignee},
    )
    return workflow_view(app)


def note_view(n: ApplicationNote) -> dict[str, Any]:
    return {
        "id": n.id,
        "author": n.author,
        "body": open_sealed(n.body_sealed, aad=n.application_id),
        "createdAt": n.created_at.isoformat() if n.created_at else None,
    }


async def add_note(session: AsyncSession, app: Application, *, author: str, body: str, actor: str) -> dict[str, Any]:
    note = ApplicationNote(application_id=app.id, author=author, body_sealed=seal(body, aad=app.id))
    session.add(note)
    await session.flush()
    await session.refresh(note)
    audit(session, app_id=app.id, actor=actor, action="note.added", ref=str(note.id), detail={"length": len(body)})
    return note_view(note)


async def notes(session: AsyncSession, app_id: str) -> list[dict[str, Any]]:
    rows = (
        (
            await session.execute(
                select(ApplicationNote)
                .where(ApplicationNote.application_id == app_id)
                .order_by(ApplicationNote.created_at.desc(), ApplicationNote.id.desc())
            )
        )
        .scalars()
        .all()
    )
    return [note_view(n) for n in rows]


def event_view(e: AuditEvent) -> dict[str, Any]:
    return {
        "id": e.id,
        "at": e.at.isoformat(),
        "actor": e.actor,
        "action": e.action,
        "ref": e.ref,
        "result": e.result,
        "detail": e.detail,  # masked when written (app/services/audit.py)
    }


async def timeline(session: AsyncSession, app_id: str, *, limit: int = 100, before: int | None = None) -> list[dict[str, Any]]:
    q = select(AuditEvent).where(AuditEvent.application_id == app_id)
    if before is not None:
        q = q.where(AuditEvent.id < before)
    rows = (await session.execute(q.order_by(AuditEvent.id.desc()).limit(limit))).scalars().all()
    return [event_view(e) for e in rows]
