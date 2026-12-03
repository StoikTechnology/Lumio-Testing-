"""Responses for app/api/health.py."""

from __future__ import annotations

from pydantic import Field

from app.api.schemas import Out


class Liveness(Out):
    ok: bool


class Readiness(Out):
    ok: bool = Field(description="True when Postgres is reachable (503 otherwise)")
    database: bool
    redis: bool = Field(description="Reported only — Redis is optional")
    engine: str = Field(description="Engine version string (policy|rate policy|approval estimate|Aion schema)")
    aionSchema: str = Field(description="Aion section schema version")
    bureau: str = Field(description="Configured credit bureau provider")
