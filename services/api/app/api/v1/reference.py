"""Reference data computed by the engines (static constants are shared as
contracts/reference-data/*.json instead)."""

from __future__ import annotations

from fastapi import APIRouter, Response

from app.aion.mapping import AION_SCHEMA_VERSION, SECTION_BY_SCREEN, SECTION_LABEL
from app.api.schemas.reference import AionSections, PanelLenders
from app.engine.assess import POLICY_VERSION
from app.engine.lender_metrix.adapter import panel_lenders
from app.engine.reference import ALL_PRODUCTS

router = APIRouter(prefix="/v1/reference", tags=["reference"])


@router.get("/panel-lenders", response_model=PanelLenders)
def get_panel_lenders(response: Response) -> PanelLenders:
    """Lenders on the panel for each Lender Metrix product (the product picker shows them).
    Changes only with the vendored matrix, so browsers may cache it for an hour."""
    products = sorted({p["matrixProduct"] for p in ALL_PRODUCTS if p.get("matrixProduct")})
    response.headers["Cache-Control"] = "public, max-age=3600"
    return PanelLenders(policyVersion=POLICY_VERSION, products={m: panel_lenders(m) for m in products})


@router.get("/aion-sections", response_model=AionSections)
def get_aion_sections(response: Response) -> AionSections:
    """The Aion section catalogue: every section key with its label, and the journey screens that
    complete each (the staff console lists sections not saved yet as well)."""
    response.headers["Cache-Control"] = "public, max-age=3600"
    return AionSections(
        schemaVersion=AION_SCHEMA_VERSION, labels=dict(SECTION_LABEL), byScreen={k: list(v) for k, v in SECTION_BY_SCREEN.items()}
    )
