"""Responses for app/api/v1/reference.py."""

from __future__ import annotations

from pydantic import Field

from app.api.schemas import Out


class PanelLenders(Out):
    policyVersion: str = Field(description="Lender Metrix version the panel was read from")
    products: dict[str, list[str]] = Field(description="Matrix product (products.json matrixProduct) → lender names")


class AionSections(Out):
    schemaVersion: str
    labels: dict[str, str] = Field(description="Section key → label, in display order")
    byScreen: dict[str, list[str]] = Field(description="Journey screen id → section keys it completes")
