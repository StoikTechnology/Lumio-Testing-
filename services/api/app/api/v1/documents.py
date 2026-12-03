"""Document uploads. Payslips go to the Anika LLM service for extraction; the
extracted figures (not the customer's own claim) feed income verification. When the
LLM service is down the document is saved as `pending` and an `extract_document`
job retries the extraction in the background (app/services/jobs.py)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Header, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import ApplicantApp, PartyDep, Session, rate_limit, remember, replay
from app.api.schemas.documents import DocumentView
from app.core import cache
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import new_id, open_sealed, seal, sha256
from app.db.models import Application, Document
from app.services import document_rules, jobs, llm_client
from app.services.audit import audit
from app.services.storage import storage

router = APIRouter(tags=["documents"])


def doc_view(d: Document) -> dict[str, Any]:
    x = open_sealed(d.extracted_sealed, aad=d.application_id) if d.extracted_sealed else None
    return document_rules.view(d.id, d.kind, d.owner, d.file_name, d.size, d.created_at, x)


async def _store(session: Session, app: Application, party_ref: str | None, kind: str, owner: str, file: UploadFile) -> dict[str, Any]:
    s = get_settings()
    document_rules.check_type(kind, file.content_type)
    data = await file.read(s.max_upload_mb * 1024 * 1024 + 1)
    return await store_bytes(session, app, party_ref, kind, owner, data, file.filename, file.content_type)


async def store_bytes(
    session: Session, app: Application, party_ref: str | None, kind: str, owner: str, data: bytes, file_name: str | None, content_type: str | None
) -> dict[str, Any]:
    """Check, store (encrypted at rest) and record one document; payslips go to Anika for extraction."""
    s = get_settings()
    document_rules.check_type(kind, content_type)
    document_rules.check_size(len(data), s.max_upload_mb)
    document_rules.check_content(data, content_type)
    doc_id = new_id("doc")
    key = f"{app.id}/{doc_id}/{document_rules.safe_name(file_name)}"
    await storage().put(key, data, content_type)
    doc = Document(
        id=doc_id,
        application_id=app.id,
        party_ref=party_ref,
        kind=kind,
        owner=owner,
        file_name=file_name,
        content_type=content_type,
        size=len(data),
        sha256=sha256(data),
        storage_key=key,
    )

    extracted = None
    if "payslip" in kind:
        try:
            if not s.extract_inline:
                raise llm_client.LlmUnavailable("extraction runs in the worker")
            extracted = await llm_client.extract_payslip(data, file_name or "payslip", content_type)
            doc.extraction_status = extracted.get("status")
        except llm_client.LlmUnavailable:
            extracted = {
                "status": "pending",
                "fields": {},
                "confidence": 0,
                "missing": [],
                "method": "unavailable" if s.extract_inline else "queued",
                "warnings": ["We're reading this payslip now. It usually takes under a minute"] if not s.extract_inline
                else ["We couldn't read this payslip yet. We'll try again shortly"],
            }
            doc.extraction_status = "pending"
            jobs.enqueue(session, "extract_document", {"documentId": doc_id}, app_id=app.id, ref=doc_id)
        doc.extracted_sealed = seal(extracted, aad=app.id)
    else:
        doc.extraction_status = "skipped"
    session.add(doc)
    audit(
        session,
        app_id=app.id,
        actor=f"party:{party_ref}" if party_ref else "applicant",
        action="document.added",
        ref=doc_id,
        result=doc.extraction_status,
        detail={"kind": kind, "size": len(data)},
    )
    await session.flush()
    return doc_view(doc)


# ── direct uploads to S3 (large files; Lambda requests are limited to 6 MB) ─────────────────
UPLOAD_TTL_S = 900


class UploadIn(BaseModel):
    kind: str = Field(min_length=2, max_length=40)
    owner: str = Field(default="primary", pattern="^(primary|partner)$")
    fileName: str = Field(min_length=1, max_length=200)
    contentType: str = Field(max_length=100)
    size: int = Field(gt=0)


class UploadOut(BaseModel):
    method: str = Field(description="s3 (POST the file to url with fields, then call complete) | multipart (use POST …/documents)")
    uploadId: str | None = None
    url: str | None = None
    fields: dict[str, str] | None = None
    expiresIn: int | None = None


async def _begin_upload(app: Application, party_ref: str | None, body: UploadIn) -> dict[str, Any]:
    s = get_settings()
    document_rules.check_type(body.kind, body.contentType)
    document_rules.check_size(body.size, s.max_upload_mb)
    if s.storage_backend != "s3":
        return {"method": "multipart"}
    upload_id = new_id("up")
    key = f"incoming/{app.id}/{upload_id}"
    presigned = await storage().presign_post(key, body.contentType, s.max_upload_mb * 1024 * 1024, s.upload_url_ttl_s)
    pending = {"appId": app.id, "party": party_ref, "kind": body.kind, "owner": body.owner, "fileName": body.fileName,
               "contentType": body.contentType, "key": key}
    await cache.set_json(f"upload:{upload_id}", {"sealed": seal(pending, aad=app.id)}, UPLOAD_TTL_S)
    return {"method": "s3", "uploadId": upload_id, "url": presigned["url"], "fields": presigned["fields"], "expiresIn": s.upload_url_ttl_s}


async def _complete_upload(session: Session, app: Application, party_ref: str | None, upload_id: str) -> dict[str, Any]:
    hit = await cache.get_json(f"upload:{upload_id}") if len(upload_id) < 64 else None
    try:
        # Sealed with the application id as associated data: another application's upload can't be opened.
        pending = open_sealed(hit["sealed"], aad=app.id) if hit else None
    except Exception:  # noqa: BLE001 — wrong application (authentication tag mismatch)
        pending = None
    if not pending or pending["appId"] != app.id or pending["party"] != party_ref:
        raise ApiError(404, "upload_not_found", "That upload has expired. Choose the file and upload it again.")
    s = get_settings()
    data = await storage().take(pending["key"], s.max_upload_mb * 1024 * 1024 + 1)
    if data is None:
        raise ApiError(409, "upload_missing", "We didn't receive the file. Choose it and upload it again.")
    await cache.delete(f"upload:{upload_id}")
    return await store_bytes(session, app, party_ref, pending["kind"], pending["owner"], data, pending["fileName"], pending["contentType"])


@router.post("/v1/applications/{app_id}/documents/uploads", response_model=UploadOut, response_model_exclude_none=True,
             dependencies=[rate_limit("upload", "rate_limit_journey")])
async def begin_upload(app: ApplicantApp, body: UploadIn) -> dict[str, Any]:
    """Start a direct upload: a short-lived presigned POST to the private bucket (exact key, size limit,
    content type and KMS encryption are all part of the signature). Without S3 (local) use POST …/documents."""
    document_rules.check_can_add(app.status)
    return await _begin_upload(app, None, body)


@router.post("/v1/applications/{app_id}/documents/uploads/{upload_id}/complete", status_code=201, response_model=DocumentView)
async def complete_upload(app: ApplicantApp, upload_id: str, session: Session) -> Any:
    """The file is in the bucket: check it (size, real file type), store it and start extraction."""
    document_rules.check_can_add(app.status)
    out = await _complete_upload(session, app, None, upload_id)
    await session.commit()
    return out


@router.post("/v1/portal/documents/uploads", response_model=UploadOut, response_model_exclude_none=True,
             dependencies=[rate_limit("upload", "rate_limit_journey")])
async def portal_begin_upload(party: PartyDep, body: UploadIn, session: Session) -> dict[str, Any]:
    app = await session.get(Application, party.application_id)
    assert app is not None
    return await _begin_upload(app, party.ref, body.model_copy(update={"owner": "primary"}))


@router.post("/v1/portal/documents/uploads/{upload_id}/complete", status_code=201, response_model=DocumentView)
async def portal_complete_upload(party: PartyDep, upload_id: str, session: Session) -> Any:
    app = await session.get(Application, party.application_id)
    assert app is not None
    out = await _complete_upload(session, app, party.ref, upload_id)
    await session.commit()
    return out


@router.post("/v1/applications/{app_id}/documents", status_code=201, response_model=DocumentView)
async def upload(
    app: ApplicantApp,
    session: Session,
    file: Annotated[UploadFile, File()],
    kind: Annotated[str, Form()],
    owner: Annotated[str, Form(pattern="^(primary|partner)$")] = "primary",
    idempotency_key: Annotated[str | None, Header()] = None,
) -> Any:
    if (r := await replay(f"{app.id}:doc", idempotency_key)) is not None:
        return r
    document_rules.check_can_add(app.status)
    out = await _store(session, app, None, kind, owner, file)
    await session.commit()
    return await remember(f"{app.id}:doc", idempotency_key, 201, out)


@router.get("/v1/applications/{app_id}/documents", response_model=list[DocumentView])
async def list_documents(app: ApplicantApp, session: Session) -> list[dict[str, Any]]:
    docs = (
        (
            await session.execute(
                select(Document).where(Document.application_id == app.id, Document.party_ref.is_(None)).order_by(Document.created_at)
            )
        )
        .scalars()
        .all()
    )
    return [doc_view(d) for d in docs]


@router.delete("/v1/applications/{app_id}/documents/{doc_id}", status_code=204, response_model=None)
async def delete_document(app: ApplicantApp, doc_id: str, session: Session) -> None:
    doc = await session.get(Document, doc_id)
    document_rules.check_can_remove(doc is not None and doc.application_id == app.id and doc.party_ref is None, app.status)
    assert doc is not None
    await session.delete(doc)
    audit(session, app_id=app.id, actor="applicant", action="document.removed", ref=doc_id)
    await session.commit()


@router.post("/v1/portal/documents", status_code=201, response_model=DocumentView)
async def portal_upload(party: PartyDep, session: Session, file: Annotated[UploadFile, File()], kind: Annotated[str, Form()]) -> Any:
    app = await session.get(Application, party.application_id)
    assert app is not None
    out = await _store(session, app, party.ref, kind, "primary", file)
    await session.commit()
    return out


@router.get("/v1/portal/documents", response_model=list[DocumentView])
async def portal_documents(party: PartyDep, session: Session) -> list[dict[str, Any]]:
    """The director's / joint applicant's own uploads (never the main applicant's or another party's)."""
    docs = (
        (
            await session.execute(
                select(Document)
                .where(Document.application_id == party.application_id, Document.party_ref == party.ref)
                .order_by(Document.created_at)
            )
        )
        .scalars()
        .all()
    )
    return [doc_view(d) for d in docs]
