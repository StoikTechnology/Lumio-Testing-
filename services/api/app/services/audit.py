from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditEvent


def audit(
    session: AsyncSession,
    *,
    app_id: str | None,
    actor: str,
    action: str,
    ref: str | None = None,
    result: str | None = None,
    detail: dict[str, Any] | None = None,
) -> None:
    """Append an audit event in the caller's transaction. `detail` must already be masked."""
    session.add(AuditEvent(application_id=app_id, actor=actor, action=action, ref=ref, result=result, detail=detail))
