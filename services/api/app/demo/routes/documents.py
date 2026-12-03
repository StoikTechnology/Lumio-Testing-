"""app/api/v1/documents.py: uploads (payslips read by the LLM service's rules parser), list, remove."""

from __future__ import annotations

from typing import Any

from app.core.digest import sha256
from app.demo import llm
from app.demo.http import Request, UploadedFile, route
from app.demo.runtime import MAX_UPLOAD_MB, Runtime, new_id
from app.demo.store import Application, Document
from app.services import document_rules


def doc_view(d: Document) -> dict[str, Any]:
    return document_rules.view(d.id, d.kind, d.owner, d.file_name, d.size, d.created_at, d.extracted)


def _store(rt: Runtime, app: Application, party_ref: str | None, kind: str, owner: str, file: UploadedFile) -> dict[str, Any]:
    document_rules.check_type(kind, file.content_type)
    data = file.data[: MAX_UPLOAD_MB * 1024 * 1024 + 1]
    document_rules.check_size(len(data), MAX_UPLOAD_MB)
    document_rules.check_content(data, file.content_type)
    doc = Document(new_id("doc"), app.id, party_ref, kind, owner, file.filename, file.content_type, len(data), sha256(data))
    if "payslip" in kind:
        doc.extracted = llm.extract_payslip(data, file.filename or "payslip", file.content_type or "application/octet-stream")
        doc.extraction_status = doc.extracted.get("status")
    else:
        doc.extraction_status = "skipped"
    rt.store.documents[doc.id] = doc
    rt.audit(app.id, f"party:{party_ref}" if party_ref else "applicant", "document.added", doc.id, doc.extraction_status, {"kind": kind, "size": len(data)})
    return doc_view(doc)


@route("POST", "/v1/applications/{app_id}/documents", status=201)
def upload(rt: Runtime, req: Request, app_id: str) -> Any:
    app = rt.applicant_app(req, app_id)
    key = req.header("idempotency-key")
    if (r := rt.replay(f"{app.id}:doc", key)) is not None:
        return r
    document_rules.check_can_add(app.status)
    out = _store(rt, app, None, req.body["kind"], req.body["owner"], req.body["file"])
    rt.queue_if_documents_ready(app, rt.now())
    return rt.remember(f"{app.id}:doc", key, 201, out)


@route("GET", "/v1/applications/{app_id}/documents")
def list_documents(rt: Runtime, req: Request, app_id: str) -> list[dict[str, Any]]:
    app = rt.applicant_app(req, app_id)
    return [doc_view(d) for d in rt.documents(app.id)]


@route("DELETE", "/v1/applications/{app_id}/documents/{doc_id}", status=204)
def delete_document(rt: Runtime, req: Request, app_id: str, doc_id: str) -> None:
    app = rt.applicant_app(req, app_id)
    doc = rt.store.documents.get(doc_id)
    document_rules.check_can_remove(doc is not None and doc.application_id == app.id and doc.party_ref is None, app.status)
    del rt.store.documents[doc_id]
    rt.audit(app.id, "applicant", "document.removed", doc_id)


@route("POST", "/v1/portal/documents", status=201)
def portal_upload(rt: Runtime, req: Request) -> dict[str, Any]:
    app, party = rt.party(req)
    return _store(rt, app, party.ref, req.body["kind"], "primary", req.body["file"])


@route("GET", "/v1/portal/documents")
def portal_documents(rt: Runtime, req: Request) -> list[dict[str, Any]]:
    app, party = rt.party(req)
    return [doc_view(d) for d in rt.documents(app.id, party.ref)]
