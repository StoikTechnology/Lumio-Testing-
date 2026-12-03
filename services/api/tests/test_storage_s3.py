"""S3 document storage: KMS-encrypted put, streamed get, never blocking the event loop."""

import io

import pytest

from app.services import storage as storage_mod


class FakeS3:
    def __init__(self):
        self.objects: dict[str, dict] = {}

    def put_object(self, **kw):
        self.objects[kw["Key"]] = kw

    def get_object(self, Bucket, Key):  # noqa: N803 — boto3 argument names
        return {"Body": io.BytesIO(self.objects[Key]["Body"])}


@pytest.fixture
def fake_s3(monkeypatch):
    import boto3

    fake = FakeS3()
    monkeypatch.setattr(boto3, "client", lambda service, region_name=None, **_: fake)
    return fake


async def test_s3_round_trip_with_kms(fake_s3):
    s3 = storage_mod.S3Storage("lumio-docs", "ap-southeast-2")
    await s3.put("app/doc.pdf", b"%PDF-1.7 payslip", "application/pdf")
    stored = fake_s3.objects["app/doc.pdf"]
    assert stored["Bucket"] == "lumio-docs"
    assert stored["ServerSideEncryption"] == "aws:kms"
    assert stored["ContentType"] == "application/pdf"
    assert await s3.get("app/doc.pdf") == b"%PDF-1.7 payslip"


async def test_default_content_type(fake_s3):
    s3 = storage_mod.S3Storage("lumio-docs", "ap-southeast-2")
    await s3.put("k", b"x", None)
    assert fake_s3.objects["k"]["ContentType"] == "application/octet-stream"
