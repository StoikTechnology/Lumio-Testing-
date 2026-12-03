from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.aion.mapping import AION_SCHEMA_VERSION
from app.api.schemas.health import Liveness, Readiness
from app.core import cache
from app.core.config import get_settings
from app.db.session import sessions
from app.services.journey import ENGINE_VERSION

router = APIRouter(tags=["health"])


@router.get("/healthz", response_model=Liveness)
async def healthz() -> dict[str, Any]:
    """Liveness — the process is up."""
    return {"ok": True}


@router.get("/readyz", response_model=Readiness, responses={503: {"model": Readiness, "description": "Postgres unreachable"}})
async def readyz() -> JSONResponse:
    """Readiness — Postgres reachable (required); Redis reported but optional."""
    s = get_settings()
    db_ok = True
    try:
        async with sessions()() as session:
            await session.execute(text("select 1"))
    except Exception:  # noqa: BLE001
        db_ok = False
    body = {
        "ok": db_ok,
        "database": db_ok,
        "redis": await cache.ping(),
        "engine": ENGINE_VERSION,
        "aionSchema": AION_SCHEMA_VERSION,
        "bureau": s.bureau_provider,
    }
    return JSONResponse(body, status_code=200 if db_ok else 503)
