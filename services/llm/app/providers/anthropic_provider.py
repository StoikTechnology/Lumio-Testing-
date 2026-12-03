"""
Claude via the Anthropic Messages API (official `anthropic` SDK, AsyncAnthropic) — Anika's model.

* Payslip extraction: the file goes to Claude as-is — a PDF as a base64 `document` block, an
  image as a base64 `image` block (plain text as a text block) — and the reply is constrained to
  PAYSLIP_SCHEMA with structured outputs (`output_config.format = json_schema`). The reply is
  still checked against the schema (`schema_errors`) before use.
* Explanations: a plain message with the guarded system prompt.
* Prompt caching: the static system prompt carries `cache_control: ephemeral` (LLM_PROMPT_CACHE).
  Prompts below the model's minimum cacheable length are processed uncached, without error.
* No `temperature` / `thinking` parameters: Sonnet / Opus 5.5 reject non-default sampling values
  and think adaptively by default (thinking blocks are skipped; only text blocks are read).

Every SDK failure (timeouts, connection errors, 429 / 529 / 5xx after the SDK's own retries,
4xx), refusal, truncation or schema-invalid reply raises ProviderError with a short `reason`
so the caller falls back to the rules parser / templates. Logs carry only a document hash,
size, media type, model, latency, token usage, stop reason and request id — never document
content, extracted fields or prompts.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import time
from pathlib import Path
from typing import Any

import anthropic
import httpx2
import orjson

from app.config import Settings, get_settings
from app.extract.schema import PAYSLIP_SCHEMA, normalise_fields, schema_errors

from .base import ProviderError, reason_for_status

log = logging.getLogger("anika.provider")

PROMPTS = Path(__file__).resolve().parents[1] / "prompts"
IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_TEXT_CHARS = 20_000
# Claude API limits: 10 MB per base64 image, 32 MB per request (PDFs included).
MAX_IMAGE_B64 = 10 * 1024 * 1024
MAX_PDF_B64 = 30 * 1024 * 1024
OUTPUT_CONFIG: dict[str, Any] = {"format": {"type": "json_schema", "schema": PAYSLIP_SCHEMA}}
INSTRUCTION = "Record this payslip."


def _safe(e: BaseException) -> str:
    """Error summary without messages / bodies (which could echo request content)."""
    parts = [type(e).__name__]
    if isinstance(e, anthropic.APIStatusError):
        parts.append(f"status={e.status_code}")
        if e.request_id:
            parts.append(f"request_id={e.request_id}")
    return " ".join(parts)


def _reason(e: BaseException) -> str:
    if isinstance(e, anthropic.APITimeoutError):
        return "timeout"
    if isinstance(e, anthropic.APIConnectionError):
        return "connection"
    if isinstance(e, anthropic.APIStatusError):
        return reason_for_status(e.status_code)
    return "error"


class AnthropicProvider:
    """LLM_PROVIDER=anthropic."""

    name = "anthropic"

    def __init__(self, settings: Settings | None = None, http_client: httpx2.AsyncClient | None = None):
        s = settings or get_settings()
        self.model, self.explain_model, self.max_tokens = s.llm_model, s.llm_explain_model, s.llm_max_tokens
        self.prompt_cache = s.llm_prompt_cache
        self.explain_timeout = s.llm_explain_timeout_s
        self.client = anthropic.AsyncAnthropic(
            api_key=s.anthropic_api_key or "unset",
            base_url=s.anthropic_base_url or None,
            timeout=s.llm_timeout_s,
            max_retries=s.llm_max_retries,
            http_client=http_client,
        )
        self.prompt = (PROMPTS / "payslip_extract.md").read_text()

    # -- requests -------------------------------------------------------------------------

    def _system(self, text: str) -> list[dict[str, Any]]:
        block: dict[str, Any] = {"type": "text", "text": text}
        if self.prompt_cache:
            block["cache_control"] = {"type": "ephemeral"}
        return [block]

    @staticmethod
    def _payslip_block(data: bytes, media_type: str, text_hint: str | None) -> dict[str, Any]:
        if media_type == "application/pdf" or media_type in IMAGE_TYPES:
            b64 = base64.standard_b64encode(data).decode()
            if media_type == "application/pdf":
                if len(b64) > MAX_PDF_B64:
                    raise ProviderError("PDF too large for the model request", "too_large")
                return {"type": "document", "source": {"type": "base64", "media_type": media_type, "data": b64}}
            if len(b64) > MAX_IMAGE_B64:
                raise ProviderError("Image too large for the model (10 MB base64 limit)", "too_large")
            return {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": b64}}
        text = text_hint if text_hint is not None else data.decode("utf-8", "replace")
        return {"type": "text", "text": f"<payslip_text>\n{text[:MAX_TEXT_CHARS]}\n</payslip_text>"}

    async def _create(self, op: str, ref: str, **kwargs: Any) -> tuple[Any, int]:
        started = time.perf_counter()
        try:
            msg = await self.client.messages.create(**kwargs)
        except anthropic.AnthropicError as e:  # APIError subclasses + client-side errors
            ms = round((time.perf_counter() - started) * 1000)
            log.warning("anthropic %s failed ref=%s model=%s ms=%d error=%s", op, ref, kwargs.get("model"), ms, _safe(e))
            raise ProviderError(f"Anthropic API error: {_safe(e)}", _reason(e)) from e
        return msg, round((time.perf_counter() - started) * 1000)

    @staticmethod
    def _usage(msg: Any) -> dict[str, int]:
        u = getattr(msg, "usage", None)
        return {
            "input": getattr(u, "input_tokens", 0) or 0,
            "output": getattr(u, "output_tokens", 0) or 0,
            "cacheWrite": getattr(u, "cache_creation_input_tokens", 0) or 0,
            "cacheRead": getattr(u, "cache_read_input_tokens", 0) or 0,
        }

    def _log_ok(self, op: str, ref: str, msg: Any, ms: int, extra: str = "") -> dict[str, int]:
        usage = self._usage(msg)
        log.info(
            "anthropic %s ok ref=%s %smodel=%s ms=%d stop=%s in=%d out=%d cache_write=%d cache_read=%d request_id=%s",
            op,
            ref,
            extra,
            getattr(msg, "model", None),
            ms,
            getattr(msg, "stop_reason", None),
            usage["input"],
            usage["output"],
            usage["cacheWrite"],
            usage["cacheRead"],
            getattr(msg, "_request_id", None),
        )
        return usage

    @staticmethod
    def _text(msg: Any, op: str = "", ref: str = "", max_tokens: int = 0) -> str:
        """Concatenated text blocks, or ProviderError for refusals / truncation / other stops."""
        stop = getattr(msg, "stop_reason", None)
        if stop == "refusal":
            raise ProviderError("Model declined the request", "refusal")
        if stop in ("max_tokens", "model_context_window_exceeded"):
            # Adaptive thinking counts toward max_tokens: raise LLM_MAX_TOKENS / LLM_EXPLAIN_MAX_TOKENS if this recurs.
            log.warning(
                "anthropic %s truncated ref=%s stop=%s max_tokens=%d out=%d",
                op,
                ref,
                stop,
                max_tokens,
                getattr(getattr(msg, "usage", None), "output_tokens", 0) or 0,
            )
            raise ProviderError(f"Response truncated ({stop})", "truncated")
        if stop != "end_turn":
            raise ProviderError(f"Unexpected stop reason {stop}", "invalid_output")
        # Thinking / redacted-thinking blocks (adaptive thinking) are skipped.
        return "".join(b.text for b in (getattr(msg, "content", None) or []) if getattr(b, "type", None) == "text")

    # -- Provider protocol ----------------------------------------------------------------

    async def extract_payslip(self, data: bytes, media_type: str, text_hint: str | None) -> dict[str, Any]:
        ref = hashlib.sha256(data).hexdigest()[:12]  # pseudonymous document id for logs
        block = self._payslip_block(data, media_type, text_hint)
        msg, ms = await self._create(
            "extract",
            ref,
            model=self.model,
            max_tokens=self.max_tokens,
            system=self._system(self.prompt),
            output_config=OUTPUT_CONFIG,
            messages=[{"role": "user", "content": [block, {"type": "text", "text": INSTRUCTION}]}],
        )
        usage = self._log_ok("extract", ref, msg, ms, f"bytes={len(data)} type={media_type} ")
        text = self._text(msg, "extract", ref, self.max_tokens)
        try:
            fields = orjson.loads(text)
        except orjson.JSONDecodeError as e:
            raise ProviderError("Model did not return structured payslip fields", "invalid_output") from e
        if errors := schema_errors(fields):
            log.warning("anthropic extract schema-invalid ref=%s fields=%s", ref, ",".join(sorted(errors))[:300])
            raise ProviderError("Model reply did not match the payslip schema", "invalid_output")
        return {"fields": normalise_fields(fields), "model": getattr(msg, "model", None) or self.model, "usage": usage}

    async def explain(self, system: str, facts: str, max_tokens: int) -> str:
        ref = hashlib.sha256(facts.encode()).hexdigest()[:12]
        msg, ms = await self._create(
            "explain",
            ref,
            model=self.explain_model,
            max_tokens=max_tokens,
            system=self._system(system),
            messages=[{"role": "user", "content": f"<FACTS>\n{facts}\n</FACTS>\nExplain this to the customer."}],
            timeout=self.explain_timeout,  # per attempt; the client default (LLM_TIMEOUT_S) is for extraction
        )
        self._log_ok("explain", ref, msg, ms)
        return self._text(msg, "explain", ref, max_tokens).strip()
