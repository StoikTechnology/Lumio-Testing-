"""Live estimates. The journey's browser has no engines: while the customer types it posts
the journey state here (debounced) and renders the customer view of the Python assessment.
Anonymous estimates (no application yet, partner sites) use only what was entered; once an
application exists the estimate also uses its verified data (server-extracted payslips,
credit file, bank data). Only the customer view is cached (sealed, in Redis) by a hash of the
hardened state; the full staff assessment is never cached for an estimate."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field

from app.api.deps import ApplicantApp, Session, rate_limit
from app.api.schemas.estimate import CustomerAssessment
from app.core.clock import engine_now
from app.core.config import get_settings
from app.services import journey

router = APIRouter(tags=["estimate"])

CACHE_HEADER = "X-Assessment-Cache"


class EstimateIn(BaseModel):
    state: dict[str, Any] = Field(description="Journey state in wire format (apps/web/src/integrations/wire.ts)")


async def _estimate(state: dict[str, Any], response: Response) -> dict[str, Any]:
    view, cached = await journey.estimate_view(state, engine_now(), ttl_s=get_settings().estimate_cache_ttl_s)
    response.headers[CACHE_HEADER] = "hit" if cached else "miss"
    return view


@router.post(
    "/v1/estimate",
    response_model=CustomerAssessment,
    dependencies=[rate_limit("estimate", "rate_limit_estimate")],
    responses={200: {"headers": {CACHE_HEADER: {"description": "hit | miss", "schema": {"type": "string"}}}}},
)
async def estimate(body: EstimateIn, session: Session, response: Response) -> dict[str, Any]:
    """Anonymous estimate from the answers alone (nothing verified yet)."""
    return await _estimate(await journey.harden(session, None, body.state), response)


@router.post(
    "/v1/applications/{app_id}/estimate",
    response_model=CustomerAssessment,
    dependencies=[rate_limit("estimate", "rate_limit_estimate")],
    responses={200: {"headers": {CACHE_HEADER: {"description": "hit | miss", "schema": {"type": "string"}}}}},
)
async def application_estimate(app: ApplicantApp, body: EstimateIn, session: Session, response: Response) -> dict[str, Any]:
    """Live estimate for the application's current (unsaved) answers, with its verified data.
    Nothing is saved — answers are saved with PUT /journey when the customer presses Continue."""
    return await _estimate(await journey.harden(session, app, body.state), response)
