"""Document uploads: what may be uploaded and removed, and the document view — with no storage or
database access (app/api/v1/documents.py stores them; the in-browser demo runtime keeps them in memory)."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from app.core.errors import ApiError

ALLOWED = {"application/pdf", "image/jpeg", "image/png", "image/heic", "text/plain"}
KIND = re.compile(r"^[a-z0-9_\-]{2,40}$")


def safe_name(name: str | None) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", name or "document")[:120]


def check_type(kind: str, content_type: str | None) -> None:
    """The document kind and file type (checked before the file is read)."""
    if not KIND.match(kind):
        raise ApiError(422, "invalid_document", "We couldn't tell what kind of document this is. Try uploading it again.")
    if content_type not in ALLOWED:
        raise ApiError(415, "unsupported_type", "We can't accept this type of file. Upload a PDF, JPG, PNG or HEIC file.")


def check_size(size: int, max_mb: int) -> None:
    """The file's size (`size` may be max_mb + 1 byte when the read was cut off)."""
    if size > max_mb * 1024 * 1024:
        raise ApiError(413, "too_large", f"This file is too large. Upload a file of {max_mb} MB or less.")
    if not size:
        raise ApiError(422, "empty_file", "This file is empty. Choose another file and try again.")


def _looks_like(data: bytes, content_type: str | None) -> bool:
    head = data[:16]
    if content_type == "application/pdf":
        return head.startswith(b"%PDF-")
    if content_type == "image/jpeg":
        return head.startswith(b"\xff\xd8\xff")
    if content_type == "image/png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if content_type == "image/heic":
        return head[4:8] == b"ftyp" and head[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"hevc", b"heim", b"heis")
    if content_type == "text/plain":
        try:
            data[:65536].decode("utf-8")
        except UnicodeDecodeError:
            return False
        return b"\x00" not in data[:65536]
    return False


def check_content(data: bytes, content_type: str | None) -> None:
    """The file really is the type it claims (its first bytes), so a script or executable can't be stored
    as a "PDF" and handed to staff later."""
    if not _looks_like(data, content_type):
        raise ApiError(415, "unsupported_type", "This file doesn't look like a PDF, JPG, PNG or HEIC file. Choose another file and try again.")


def check_can_add(app_status: str) -> None:
    # Documents keep coming after submission (the verification stage) — the credit team sees them as they arrive.
    if app_status == "withdrawn":
        raise ApiError(409, "application_locked", "This application has been withdrawn, so you can't add documents.")


def check_can_remove(found: bool, app_status: str) -> None:
    """`found`: the document exists on this application and is the applicant's own (not a party's)."""
    if not found:
        raise ApiError(404, "not_found", "We couldn't find that document. Reload the page and try again.")
    if app_status != "draft":
        raise ApiError(409, "application_locked", "You can't remove documents after you submit your application. Contact us if you need to replace one.")


def view(
    doc_id: str, kind: str, owner: str, file_name: str | None, size: int, created_at: datetime | None, extraction: dict[str, Any] | None
) -> dict[str, Any]:
    """The document as the API returns it (DocumentView)."""
    return {
        "documentId": doc_id,
        "kind": kind,
        "owner": owner,
        "fileName": file_name,
        "size": size,
        "uploadedAt": created_at.isoformat() if created_at else None,
        "extraction": extraction,
    }
