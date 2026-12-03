"""Model provider factory: Claude (Anthropic API) by default; OpenAI / Azure OpenAI as an optional alternative."""

from __future__ import annotations

from app.config import Settings, get_settings
from app.logsafety import lock_down_sdk_logging

from .base import Provider, ProviderError

__all__ = ["Provider", "ProviderError", "make_provider"]


def make_provider(settings: Settings | None = None) -> Provider | None:
    """The configured provider, or None for LLM_PROVIDER=none / missing credentials in development
    or test (rules parser + templates only — no external calls)."""
    s = settings or get_settings()
    if not s.llm_enabled:
        return None
    if s.llm_provider == "anthropic":
        from .anthropic_provider import AnthropicProvider

        lock_down_sdk_logging()  # after the SDK import, which may have reset its loggers (ANTHROPIC_LOG)
        return AnthropicProvider(s)
    from .openai_provider import OpenAIProvider

    lock_down_sdk_logging()
    return OpenAIProvider(s)
