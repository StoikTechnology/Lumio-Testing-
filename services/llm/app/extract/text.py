"""Text layer of a PDF (no OCR — scanned payslips go to the vision model)."""

from __future__ import annotations

import io

from pypdf import PdfReader
from pypdf.errors import PdfReadError


def pdf_text(data: bytes, max_pages: int = 6) -> str:
    try:
        reader = PdfReader(io.BytesIO(data))
        return "\n".join((page.extract_text(extraction_mode="layout") or "") for page in reader.pages[:max_pages])
    except (PdfReadError, ValueError, KeyError):
        return ""


def has_text(text: str) -> bool:
    return len("".join(text.split())) >= 40
