"""Direct uploads to S3 (large files) and extraction in the worker (Lambda's 30 s API limit)."""

from __future__ import annotations

import pytest

from app.core.config import get_settings
from app.services import storage as storage_mod

from .conftest import auth

pytestmark = pytest.mark.asyncio(loop_scope="session")

PDF = b"%PDF-1.7\n" + b"0" * 2048


class FakeS3Storage:
    def __init__(self):
        self.objects: dict[str, bytes] = {}
        self.presigned: list[dict] = []

    async def put(self, key, data, content_type):
        self.objects[key] = data

    async def get(self, key):
        return self.objects[key]

    async def presign_post(self, key, content_type, max_bytes, ttl_s):
        self.presigned.append({"key": key, "contentType": content_type, "max": max_bytes, "ttl": ttl_s})
        return {"url": "https://bucket.s3.ap-southeast-2.amazonaws.com/", "fields": {"key": key, "Content-Type": content_type, "policy": "p"}}

    async def take(self, key, limit):
        data = self.objects.pop(key, None)
        return data[:limit] if data is not None else None


@pytest.fixture
def s3(monkeypatch):
    fake = FakeS3Storage()
    monkeypatch.setattr(get_settings(), "storage_backend", "s3")
    monkeypatch.setattr(storage_mod, "storage", lambda: fake)
    from app.api.v1 import documents
    from app.services import jobs

    monkeypatch.setattr(documents, "storage", lambda: fake)
    monkeypatch.setattr(jobs, "storage", lambda: fake)
    return fake


async def start(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    assert r.status_code in (200, 201), r.text
    return r.json()["applicationId"], r.json()["resumeToken"]


async def test_direct_upload_round_trip(api, s3, fake_llm, monkeypatch):
    monkeypatch.setattr(get_settings(), "extract_inline", False)
    app_id, token = await start(api)
    body = {"kind": "payslip", "fileName": "payslip.pdf", "contentType": "application/pdf", "size": len(PDF)}
    r = await api.post(f"/v1/applications/{app_id}/documents/uploads", json=body, headers=auth(token))
    assert r.status_code == 200, r.text
    up = r.json()
    assert up["method"] == "s3" and up["fields"]["key"].startswith(f"incoming/{app_id}/") and up["expiresIn"] == 300
    assert s3.presigned[0]["max"] == get_settings().max_upload_mb * 1024 * 1024

    s3.objects[up["fields"]["key"]] = PDF  # the browser's POST to S3
    done = await api.post(f"/v1/applications/{app_id}/documents/uploads/{up['uploadId']}/complete", headers=auth(token))
    assert done.status_code == 201, done.text
    doc = done.json()
    assert doc["extraction"]["status"] == "pending" and doc["extraction"]["method"] == "queued"
    assert up["fields"]["key"] not in s3.objects, "the incoming copy is removed once stored"
    assert fake_llm == []  # nothing extracted during the request
    await api.drain()
    docs = (await api.get(f"/v1/applications/{app_id}/documents", headers=auth(token))).json()
    assert docs[0]["extraction"]["status"] != "pending" and fake_llm == ["payslip.pdf"]

    # the upload id is single use
    again = await api.post(f"/v1/applications/{app_id}/documents/uploads/{up['uploadId']}/complete", headers=auth(token))
    assert again.status_code == 404


async def test_direct_upload_checks_type_size_and_owner(api, s3):
    app_id, token = await start(api)
    other_id, other_token = await start(api)
    base = {"kind": "payslip", "fileName": "p.pdf", "contentType": "application/pdf", "size": 10}
    assert (await api.post(f"/v1/applications/{app_id}/documents/uploads", json={**base, "contentType": "text/html"},
                           headers=auth(token))).status_code == 415
    assert (await api.post(f"/v1/applications/{app_id}/documents/uploads", json={**base, "size": 10**9},
                           headers=auth(token))).status_code == 413
    up = (await api.post(f"/v1/applications/{app_id}/documents/uploads", json=base, headers=auth(token))).json()
    # another application can't finish (or learn about) this upload
    r = await api.post(f"/v1/applications/{other_id}/documents/uploads/{up['uploadId']}/complete", headers=auth(other_token))
    assert r.status_code == 404
    # a file that isn't the type it claimed is refused after upload
    s3.objects[up["fields"]["key"]] = b"MZ\x90\x00 not a pdf"
    r = await api.post(f"/v1/applications/{app_id}/documents/uploads/{up['uploadId']}/complete", headers=auth(token))
    assert r.status_code == 415


async def test_local_storage_answers_multipart(api):
    app_id, token = await start(api)
    body = {"kind": "payslip", "fileName": "p.pdf", "contentType": "application/pdf", "size": 10}
    r = await api.post(f"/v1/applications/{app_id}/documents/uploads", json=body, headers=auth(token))
    assert r.status_code == 200 and r.json() == {"method": "multipart"}
