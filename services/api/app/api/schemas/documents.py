"""Responses for app/api/v1/documents.py."""

from __future__ import annotations

from typing import Any

from pydantic import Field

from app.api.schemas import Out


class DocumentView(Out):
    """A stored document (documents.doc_view)."""

    documentId: str
    kind: str
    owner: str = Field(description="primary | partner")
    fileName: str | None
    size: int
    uploadedAt: str | None
    extraction: dict[str, Any] | None = Field(
        description="Anika payslip extraction (LLM service): status, fields, fieldConfidence, confidence, missing, warnings, method"
    )
