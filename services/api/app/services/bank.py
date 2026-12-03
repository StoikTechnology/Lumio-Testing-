"""Connect your bank: the application's open banking connection (rules: bank_rules.py, provider:
bank_provider.py). Only the provider's answer sets the verified bank data the engines use
(applications.bank_connected / bank_conduct); the journey state's bankConnected is never trusted."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import open_sealed, seal
from app.db.models import Application
from app.services import bank_rules
from app.services.audit import audit
from app.services.bank_provider import provider


def _record(app: Application) -> dict[str, Any] | None:
    return open_sealed(app.bank_sealed, aad=app.id) if app.bank_sealed else None


def _connected(app: Application, record: dict[str, Any], result: dict[str, Any]) -> dict[str, Any]:
    record = {**record, "status": "connected", "connectedAt": datetime.now(UTC).isoformat(), "redirectUrl": None}
    app.bank_sealed = seal(record, aad=app.id)
    app.bank_connected, app.bank_conduct = True, result.get("conduct") or "clean"
    return record


async def status(session: AsyncSession, app: Application) -> dict[str, Any]:
    """The connection; a pending consent is checked with the provider (it completes on its site)."""
    p = provider()
    record = _record(app)
    if record and record.get("status") == "pending":
        result = await p.result(record["ref"])
        if result is not None:
            record = _connected(app, record, result)
            audit(session, app_id=app.id, actor="api", action="bank.connected", result=p.id)
    if record is None and app.bank_connected:  # verified by our credit team (POST /v1/staff/applications/{id}/bank)
        record = {"status": "connected"}
    return bank_rules.view(p.info(), record, p.institutions())


async def connect(session: AsyncSession, app: Application, institutions: list[str], months: int, consent: bool) -> dict[str, Any]:
    bank_rules.check_can_connect(app.status)
    p = provider()
    available = p.institutions()
    chosen = bank_rules.check_connect(institutions, months, consent, available)
    started = await p.start(app_id=app.id, institutions=chosen, months=months)
    record: dict[str, Any] = {
        "provider": p.id,
        "ref": started.ref,
        "status": "pending",
        "institutions": chosen,
        "months": months,
        "startedAt": datetime.now(UTC).isoformat(),
        "redirectUrl": started.redirect_url,
    }
    audit(
        session,
        app_id=app.id,
        actor="applicant",
        action="bank.consented",
        result=p.id,
        detail={"institutions": len(chosen), "months": months},
    )
    if started.result is not None:
        record = _connected(app, record, started.result)
        audit(session, app_id=app.id, actor="api", action="bank.connected", result=p.id)
    else:
        app.bank_sealed = seal(record, aad=app.id)
    return bank_rules.view(p.info(), record, available)


async def disconnect(session: AsyncSession, app: Application) -> dict[str, Any]:
    """Stop sharing: the provider's consent is revoked and the verified bank data is cleared."""
    bank_rules.check_can_connect(app.status)
    p = provider()
    record = _record(app)
    if record and record.get("ref"):
        await p.revoke(record["ref"])
    app.bank_sealed, app.bank_connected, app.bank_conduct = None, False, None
    audit(session, app_id=app.id, actor="applicant", action="bank.disconnected", result=p.id)
    return bank_rules.view(p.info(), None, p.institutions())
