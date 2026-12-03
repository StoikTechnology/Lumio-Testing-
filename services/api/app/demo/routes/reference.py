"""app/api/v1/reference.py: reference data computed by the engines."""

from __future__ import annotations

from typing import Any

from app.aion.mapping import AION_SCHEMA_VERSION, SECTION_BY_SCREEN, SECTION_LABEL
from app.demo.http import Request, route
from app.demo.runtime import Runtime
from app.engine.assess import POLICY_VERSION
from app.engine.lender_metrix.adapter import panel_lenders
from app.engine.reference import ALL_PRODUCTS


@route("GET", "/v1/reference/panel-lenders")
def get_panel_lenders(rt: Runtime, req: Request) -> dict[str, Any]:
    products = sorted({p["matrixProduct"] for p in ALL_PRODUCTS if p.get("matrixProduct")})
    return {"policyVersion": POLICY_VERSION, "products": {m: panel_lenders(m) for m in products}}


@route("GET", "/v1/reference/aion-sections")
def get_aion_sections(rt: Runtime, req: Request) -> dict[str, Any]:
    return {"schemaVersion": AION_SCHEMA_VERSION, "labels": dict(SECTION_LABEL), "byScreen": {k: list(v) for k, v in SECTION_BY_SCREEN.items()}}
