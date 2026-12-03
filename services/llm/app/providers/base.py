from __future__ import annotations

from typing import Any, Protocol


class ProviderError(Exception):
    """The model could not be reached or returned something unusable (callers fall back to rules / templates).

    `reason` is a short machine-readable code (never document content), surfaced as `llmError`
    on extraction results: timeout | connection | rate_limited | overloaded | server_error |
    auth | rejected | too_large | refusal | truncated | invalid_output | error.
    """

    def __init__(self, message: str, reason: str = "error"):
        super().__init__(message)
        self.reason = reason


def reason_for_status(status: int) -> str:
    if status == 429:
        return "rate_limited"
    if status == 529:
        return "overloaded"
    if status in (401, 403):
        return "auth"
    if status == 413:
        return "too_large"
    if status in (408, 504):
        return "timeout"
    if status >= 500:
        return "server_error"
    return "rejected"


class Provider(Protocol):
    name: str  # "anthropic" | "openai" | "azure"
    model: str  # extraction model (Azure: deployment name)
    explain_model: str  # explanation model (Azure: deployment name)

    async def extract_payslip(self, data: bytes, media_type: str, text_hint: str | None) -> dict[str, Any]: ...

    async def explain(self, system: str, facts: str, max_tokens: int) -> str: ...
