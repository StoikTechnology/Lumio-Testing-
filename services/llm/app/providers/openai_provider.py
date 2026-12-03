"""
Optional alternative to Claude (the default, see anthropic_provider.py).

OpenAI-family provider (OpenAI API or Azure OpenAI) using the official `openai` SDK and the
Chat Completions API — the surface with the widest Azure OpenAI compatibility.

* Payslip extraction: Structured Outputs (`response_format` = strict `json_schema`, see
  app/extract/schema.py). Input is the PDF text layer for text PDFs, an `image_url` data URL
  for images, and — for scanned PDFs with no text layer — a `file` content part (disable with
  LLM_PDF_FILE_INPUT=false, in which case the scan goes to the rules/manual-review path).
* Explanations: a plain chat completion with the guarded system prompt.

Every SDK failure, refusal, content-filter stop, truncation or unparseable reply is raised as
ProviderError so the caller falls back to the rules parser / templates. Log lines and error
messages carry only error class, HTTP status and request id — never document content.
"""

from __future__ import annotations

import base64
import logging
from pathlib import Path
from typing import Any

import httpx2
import openai
import orjson
from openai import AsyncAzureOpenAI, AsyncOpenAI

from app.config import Settings, get_settings
from app.extract.schema import PAYSLIP_SCHEMA, normalise_fields
from app.extract.text import has_text, pdf_text

from .base import ProviderError, reason_for_status

log = logging.getLogger("anika.provider")

PROMPTS = Path(__file__).resolve().parents[1] / "prompts"
IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_TEXT_CHARS = 20_000
RESPONSE_FORMAT: dict[str, Any] = {
    "type": "json_schema",
    "json_schema": {"name": "payslip", "strict": True, "schema": PAYSLIP_SCHEMA},
}


def _safe(e: BaseException) -> str:
    """Error summary without response bodies (which could echo request content)."""
    parts = [type(e).__name__]
    if isinstance(e, openai.APIStatusError):
        parts.append(f"status={e.status_code}")
        if e.request_id:
            parts.append(f"request_id={e.request_id}")
    return " ".join(parts)


def _reason(e: BaseException) -> str:
    if isinstance(e, openai.APITimeoutError):
        return "timeout"
    if isinstance(e, openai.APIConnectionError):
        return "connection"
    if isinstance(e, openai.APIStatusError):
        return reason_for_status(e.status_code)
    return "error"


class OpenAIProvider:
    """LLM_PROVIDER=openai (AsyncOpenAI) or LLM_PROVIDER=azure (AsyncAzureOpenAI).

    For Azure, `model` / `explain_model` are deployment names; the SDK routes each request to
    `{endpoint}/openai/deployments/{model}/chat/completions?api-version=...`.
    """

    def __init__(self, settings: Settings | None = None, http_client: httpx2.AsyncClient | None = None):
        s = settings or get_settings()
        self.name: str = s.llm_provider if s.llm_provider in ("openai", "azure") else "openai"
        self.model, self.explain_model, self.max_tokens = s.llm_model, s.llm_explain_model, s.llm_max_tokens
        self.pdf_file_input = s.llm_pdf_file_input
        self.explain_timeout = s.llm_explain_timeout_s
        self.client: AsyncOpenAI
        if self.name == "azure":
            self.client = AsyncAzureOpenAI(
                azure_endpoint=s.azure_openai_endpoint,
                api_key=s.azure_openai_api_key or "unset",
                api_version=s.azure_openai_api_version,
                timeout=s.llm_timeout_s,
                max_retries=s.llm_max_retries,
                http_client=http_client,
            )
        else:
            self.client = AsyncOpenAI(
                api_key=s.openai_api_key or "unset",
                base_url=s.openai_base_url or None,
                organization=s.openai_org_id or None,
                timeout=s.llm_timeout_s,
                max_retries=s.llm_max_retries,
                http_client=http_client,
            )
        self.prompt = (PROMPTS / "payslip_extract.md").read_text()

    # -- requests -------------------------------------------------------------------------

    def _payslip_content(self, data: bytes, media_type: str, text_hint: str | None) -> list[dict[str, Any]]:
        if media_type in IMAGE_TYPES:
            url = f"data:{media_type};base64,{base64.standard_b64encode(data).decode()}"
            return [{"type": "image_url", "image_url": {"url": url, "detail": "high"}}]
        if media_type == "application/pdf":
            text = text_hint if text_hint is not None else pdf_text(data)
            if has_text(text):
                return [{"type": "text", "text": f"<payslip_text>\n{text[:MAX_TEXT_CHARS]}\n</payslip_text>"}]
            if not self.pdf_file_input:
                raise ProviderError("Scanned PDF and file inputs are disabled (LLM_PDF_FILE_INPUT=false)", "rejected")
            b64 = base64.standard_b64encode(data).decode()
            return [{"type": "file", "file": {"filename": "payslip.pdf", "file_data": f"data:application/pdf;base64,{b64}"}}]
        text = text_hint if text_hint is not None else data.decode("utf-8", "replace")
        return [{"type": "text", "text": f"<payslip_text>\n{text[:MAX_TEXT_CHARS]}\n</payslip_text>"}]

    def _extra(self) -> dict[str, Any]:
        # Don't keep completions in the OpenAI dashboard (Azure API versions may not accept `store`).
        return {"store": False} if self.name == "openai" else {}

    async def _complete(self, **kwargs: Any) -> Any:
        try:
            return await self.client.chat.completions.create(**kwargs, **self._extra())
        except openai.APIError as e:  # connection, timeout, 4xx/5xx, rate limit, validation
            log.warning("%s chat completion failed: %s", self.name, _safe(e))
            raise ProviderError(f"{self.name} API error: {_safe(e)}", _reason(e)) from e
        except openai.OpenAIError as e:
            log.warning("%s client error: %s", self.name, _safe(e))
            raise ProviderError(f"{self.name} client error: {_safe(e)}") from e

    @staticmethod
    def _message(completion: Any) -> tuple[str, str]:
        """Return (text, finish_reason) or raise ProviderError for refusals / filters / truncation."""
        if not getattr(completion, "choices", None):
            raise ProviderError("Empty completion", "invalid_output")
        choice = completion.choices[0]
        finish = choice.finish_reason
        if getattr(choice.message, "refusal", None):
            raise ProviderError("Model refused the request", "refusal")
        if finish == "content_filter":
            raise ProviderError("Response blocked by content filter", "refusal")
        if finish == "length":
            raise ProviderError("Response truncated (max tokens)", "truncated")
        return (choice.message.content or ""), finish

    @staticmethod
    def _usage(completion: Any) -> dict[str, int]:
        u = getattr(completion, "usage", None)
        return {"input": getattr(u, "prompt_tokens", 0) or 0, "output": getattr(u, "completion_tokens", 0) or 0}

    # -- Provider protocol ----------------------------------------------------------------

    async def extract_payslip(self, data: bytes, media_type: str, text_hint: str | None) -> dict[str, Any]:
        content = self._payslip_content(data, media_type, text_hint)
        completion = await self._complete(
            model=self.model,
            max_completion_tokens=self.max_tokens,
            response_format=RESPONSE_FORMAT,
            messages=[
                {"role": "system", "content": self.prompt},
                {"role": "user", "content": [*content, {"type": "text", "text": "Record this payslip."}]},
            ],
        )
        text, _ = self._message(completion)
        try:
            fields = orjson.loads(text)
        except orjson.JSONDecodeError as e:
            raise ProviderError("Model did not return structured payslip fields", "invalid_output") from e
        if not isinstance(fields, dict):
            raise ProviderError("Model did not return structured payslip fields", "invalid_output")
        # Azure reports the underlying model name; fall back to the configured model/deployment.
        return {"fields": normalise_fields(fields), "model": completion.model or self.model, "usage": self._usage(completion)}

    async def explain(self, system: str, facts: str, max_tokens: int) -> str:
        completion = await self._complete(
            model=self.explain_model,
            max_completion_tokens=max_tokens,
            timeout=self.explain_timeout,  # per attempt; the client default (LLM_TIMEOUT_S) is for extraction
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": f"<FACTS>\n{facts}\n</FACTS>\nExplain this to the customer."},
            ],
        )
        text, _ = self._message(completion)
        return text.strip()
