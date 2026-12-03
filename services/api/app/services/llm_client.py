"""Client for the Anika LLM service (services/llm)."""

from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import get_settings

log = logging.getLogger("lumio.llm")


class LlmUnavailable(Exception):
    pass


def _sign(request: httpx.Request) -> None:
    """AWS: the LLM service is a Lambda function URL with AWS_IAM auth. Sign the request (SigV4, service
    "lambda") with the API's own role, so only the API can call it. The shared token travels separately."""
    import boto3
    from botocore.auth import SigV4Auth
    from botocore.awsrequest import AWSRequest

    s = get_settings()
    creds = boto3.Session().get_credentials()
    if creds is None:
        raise LlmUnavailable("No AWS credentials to sign the LLM service request")
    aws = AWSRequest(method=request.method, url=str(request.url), data=request.content,
                     headers={"content-type": request.headers.get("content-type", ""), "host": request.url.host})
    SigV4Auth(creds.get_frozen_credentials(), "lambda", s.aws_region).add_auth(aws)
    for name, value in aws.headers.items():
        request.headers[name] = value


async def _post(path: str, *, timeout: float, transport: httpx.AsyncBaseTransport | None, **body: Any) -> httpx.Response:
    s = get_settings()
    async with httpx.AsyncClient(timeout=timeout, transport=transport) as c:
        request = c.build_request("POST", f"{s.llm_service_url.rstrip('/')}{path}", headers={"X-Lumio-Service-Token": s.llm_service_token}, **body)
        request.read()
        if s.llm_service_sigv4:
            _sign(request)
        return await c.send(request)


MAX_EXTRACT_BYTES = 4 * 1024 * 1024


async def extract_payslip(
    data: bytes, file_name: str, content_type: str | None, transport: httpx.AsyncBaseTransport | None = None
) -> dict[str, Any]:
    """POST /v1/extract/payslip → {status, fields, confidence, warnings, missing, method, ...}."""
    if len(data) > MAX_EXTRACT_BYTES:
        # Lambda takes at most 6 MB a request (less once encoded): a larger file goes to a person, not to Anika.
        return {"status": "needs_review", "fields": {}, "confidence": 0, "missing": [], "method": "too_large",
                "warnings": ["This payslip is too large to read automatically. Our team will check it"]}
    try:
        res = await _post("/v1/extract/payslip", timeout=60, transport=transport,
                          files={"file": (file_name, data, content_type or "application/octet-stream")})
    except httpx.HTTPError as e:
        raise LlmUnavailable(str(e)) from e
    if res.status_code >= 500:
        raise LlmUnavailable(f"LLM service returned {res.status_code}")
    if res.status_code == 413:
        return {"status": "needs_review", "fields": {}, "confidence": 0, "missing": [], "method": "too_large",
                "warnings": ["This payslip is too large to read automatically. Our team will check it"]}
    res.raise_for_status()
    return res.json()


async def explain(topic: str, facts: dict[str, Any], transport: httpx.AsyncBaseTransport | None = None) -> dict[str, Any]:
    """POST /v1/anika/explain → {text, method}. Facts must be customer-safe."""
    try:
        res = await _post("/v1/anika/explain", timeout=30, transport=transport, json={"topic": topic, "facts": facts})
        res.raise_for_status()
    except httpx.HTTPError as e:
        raise LlmUnavailable(str(e)) from e
    return res.json()
