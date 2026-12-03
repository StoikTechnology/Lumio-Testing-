"""Document storage: local disk (development) or S3 (production, SSE-KMS bucket)."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from app.core.config import get_settings


class Storage:
    async def put(self, key: str, data: bytes, content_type: str | None) -> None: ...
    async def get(self, key: str) -> bytes: ...

    async def presign_post(self, key: str, content_type: str, max_bytes: int, ttl_s: int) -> dict[str, Any]:
        raise NotImplementedError("Direct uploads need S3")

    async def take(self, key: str, limit: int) -> bytes | None:
        """Read (up to `limit` bytes) and delete an incoming upload. None when it isn't there."""
        raise NotImplementedError("Direct uploads need S3")


class LocalStorage(Storage):
    def __init__(self, root: str):
        self.root = Path(root)

    async def put(self, key: str, data: bytes, content_type: str | None) -> None:
        path = self.root / key
        await asyncio.to_thread(path.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(path.write_bytes, data)

    async def get(self, key: str) -> bytes:
        return await asyncio.to_thread((self.root / key).read_bytes)


class S3Storage(Storage):
    def __init__(self, bucket: str, region: str):
        import boto3
        from botocore.config import Config

        # Virtual-hosted, regional SigV4 URLs (presigned POSTs must name the regional endpoint).
        self.bucket = bucket
        self.client = boto3.client("s3", region_name=region, endpoint_url=f"https://s3.{region}.amazonaws.com",
                                   config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))

    async def put(self, key: str, data: bytes, content_type: str | None) -> None:
        await asyncio.to_thread(
            self.client.put_object,
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type or "application/octet-stream",
            ServerSideEncryption="aws:kms",
        )

    async def get(self, key: str) -> bytes:
        def _read() -> bytes:
            obj = self.client.get_object(Bucket=self.bucket, Key=key)
            return obj["Body"].read()

        return await asyncio.to_thread(_read)

    async def presign_post(self, key: str, content_type: str, max_bytes: int, ttl_s: int) -> dict[str, Any]:
        """A browser upload to exactly this key: the size range, content type and KMS encryption are signed,
        so the browser can't change them. The bucket policy also refuses unencrypted writes."""
        fields = {"Content-Type": content_type, "x-amz-server-side-encryption": "aws:kms"}
        conditions = [{"Content-Type": content_type}, {"x-amz-server-side-encryption": "aws:kms"}, ["content-length-range", 1, max_bytes]]
        return await asyncio.to_thread(
            self.client.generate_presigned_post, Bucket=self.bucket, Key=key, Fields=fields, Conditions=conditions, ExpiresIn=ttl_s
        )

    async def take(self, key: str, limit: int) -> bytes | None:
        def _take() -> bytes | None:
            try:
                obj = self.client.get_object(Bucket=self.bucket, Key=key)
            except self.client.exceptions.NoSuchKey:
                return None
            data = obj["Body"].read(limit)
            self.client.delete_object(Bucket=self.bucket, Key=key)
            return data

        return await asyncio.to_thread(_take)


_storage: Storage | None = None


def storage() -> Storage:
    global _storage
    if _storage is None:
        s = get_settings()
        _storage = S3Storage(s.s3_bucket, s.s3_region) if s.storage_backend == "s3" else LocalStorage(s.storage_dir)
    return _storage
