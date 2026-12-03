"""Anika LLM service — internal FastAPI app called by the core API (never by browsers)."""

from __future__ import annotations

import hmac
import logging
from functools import lru_cache
from typing import Annotated, Any

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app import cache
from app.anika.explain import Topic, explain
from app.config import get_settings
from app.extract.payslip import extract
from app.extract.schema import PROMPT_VERSION
from app.logsafety import lock_down_sdk_logging
from app.providers import make_provider
from app.providers.base import Provider

# Our handler goes on the root first, so the SDKs' own basicConfig (ANTHROPIC_LOG / OPENAI_LOG) becomes a no-op.
logging.basicConfig(level=get_settings().log_level, format='{"level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}')
# Privacy: at DEBUG / INFO the SDKs / HTTP clients log full request options (base64 documents, prompts,
# facts). Import them now (so their env-driven setup_logging() has run) and drop their records below
# WARNING whatever LOG_LEVEL is. Our own loggers log ids, sizes and usage only.
lock_down_sdk_logging()
ALLOWED = {"application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "text/plain"}

app = FastAPI(title="Anika LLM service", version="2.0.0", docs_url=None if get_settings().environment == "production" else "/docs")


@lru_cache
def _provider() -> Provider | None:
    return make_provider()


def provider() -> Provider | None:
    """The configured model provider (Claude by default; OpenAI / Azure optional), or None (rules parser / templates only).
    One instance per process so the SDK's HTTP connection pool is reused across requests."""
    return _provider()


def authorised(
    authorization: Annotated[str | None, Header()] = None,
    x_lumio_service_token: Annotated[str | None, Header()] = None,
) -> None:
    """The core API's shared secret. On AWS the function URL already requires the API's IAM signature,
    which uses the Authorization header, so the token travels in X-Lumio-Service-Token instead."""
    token = (x_lumio_service_token or (authorization or "").removeprefix("Bearer ")).strip()
    if not hmac.compare_digest(token.encode(), get_settings().service_token.encode()):
        raise HTTPException(401, "Service token required")


Auth = Depends(authorised)


class ExplainIn(BaseModel):
    topic: Topic
    facts: dict[str, Any] = Field(description="Customer-safe facts only (the API's customer view)")
    maxWords: int = Field(default=90, ge=20, le=200)


@app.get("/healthz")
async def healthz() -> dict[str, Any]:
    """Liveness + configuration summary. Reports provider and model/deployment names only — never keys or endpoints."""
    s = get_settings()
    on = s.llm_enabled
    return {
        "ok": True,
        "llm": s.llm_provider if on else "disabled",
        # Provider selected but credentials missing → running on rules/templates; worth alerting on.
        "llmConfigured": on or s.llm_provider == "none",
        "model": s.llm_model if on else None,
        "explainModel": s.llm_explain_model if on else None,
        "azureApiVersion": s.azure_openai_api_version if on and s.llm_provider == "azure" else None,
        "promptVersion": PROMPT_VERSION,
        "redis": await cache.ping(),
    }


@app.post("/v1/extract/payslip", dependencies=[Auth])
async def extract_payslip(file: Annotated[UploadFile, File()], p: Annotated[Provider | None, Depends(provider)]) -> dict[str, Any]:
    if file.content_type not in ALLOWED:
        raise HTTPException(415, f"Unsupported type {file.content_type}")
    limit = get_settings().max_file_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "File too large")
    return await extract(data, file.filename or "payslip", file.content_type or "application/octet-stream", p)


@app.post("/v1/anika/explain", dependencies=[Auth])
async def anika_explain(body: ExplainIn, p: Annotated[Provider | None, Depends(provider)]) -> dict[str, Any]:
    return await explain(body.topic, body.facts, p, body.maxWords)
