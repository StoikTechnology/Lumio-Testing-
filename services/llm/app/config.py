"""Anika LLM service configuration (see services/llm/.env.example).

The model for Anika is Claude via the Anthropic API (LLM_PROVIDER=anthropic, the default).
LLM_PROVIDER=none keeps all processing inside this service (rules parser + templates; used in
dev / CI). OpenAI / Azure OpenAI remain available as an optional alternative provider.

Data handling: payslips and application facts belong to Australian credit applicants. Before
production, confirm the Anthropic commercial terms that apply to the API organisation (data
retention / zero-data-retention arrangement, processing locations) with your privacy and
compliance team — APP 8 cross-border disclosure applies. See README.md.

Credentials: if the selected provider has no credentials, the service refuses to start in
staging / production; in development / test it logs a warning and runs as `none`.

Time budget: the core API waits CALLER_LIMITS_S (60 s extraction, 30 s explanations). Every
model call runs under its own per-attempt timeout (LLM_TIMEOUT_S / LLM_EXPLAIN_TIMEOUT_S), with
LLM_MAX_RETRIES SDK retries, inside an overall deadline (LLM_EXTRACT_DEADLINE_S /
LLM_EXPLAIN_DEADLINE_S). When the deadline passes, the service returns the rules / template
result. Startup checks that timeout x (retries + 1) <= deadline < caller limit. In staging /
production the service refuses to start if the check fails; otherwise it logs a warning.

SDK logging: ANTHROPIC_LOG / OPENAI_LOG=debug|info make the SDKs log request bodies (base64
payslips). The service refuses to start with them in staging / production, and warns otherwise (the
loggers stay filtered regardless; see app/logsafety.py).
"""

from __future__ import annotations

import logging
from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.logsafety import sdk_log_env_problems

log = logging.getLogger("anika.config")

# Defaults per provider when LLM_MODEL / LLM_EXPLAIN_MODEL are blank.
#   anthropic: Sonnet for extraction (accuracy), Haiku for short explanations (cost, no thinking by default).
#   openai/azure: placeholders — set your own model / Azure deployment names.
DEFAULT_MODELS: dict[str, tuple[str, str]] = {
    "anthropic": ("claude-sonnet-5-5", "claude-haiku-5-5"),
    "openai": ("gpt-4.1", "gpt-4.1-mini"),
    "azure": ("gpt-4.1", "gpt-4.1-mini"),
    "none": ("", ""),
}
STRICT_ENVIRONMENTS = ("staging", "production")
# How long the core API (services/api/app/services/llm_client.py) waits before giving up.
CALLER_LIMITS_S = {"extract": 60.0, "explain": 30.0}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "test", "staging", "production"] = "development"
    log_level: str = "INFO"
    # Shared secret the core API presents (internal service — never exposed to browsers).
    service_token: str = "dev-llm-token"

    # anthropic (default) | none (rules parser + templates only, no external calls) | openai | azure (optional alternatives)
    llm_provider: Literal["anthropic", "none", "openai", "azure"] = "anthropic"

    # --- Anthropic / Claude (LLM_PROVIDER=anthropic) ---
    anthropic_api_key: str = ""
    anthropic_base_url: str = ""  # optional, e.g. a corporate gateway; blank = SDK default
    # Mark the static system prompt with cache_control (prompt caching). Prompts shorter than the
    # model's minimum cacheable length are simply not cached (no error).
    llm_prompt_cache: bool = True

    # --- OpenAI (LLM_PROVIDER=openai, optional alternative) ---
    openai_api_key: str = ""
    openai_base_url: str = ""
    openai_org_id: str = ""

    # --- Azure OpenAI (LLM_PROVIDER=azure, optional alternative) ---
    azure_openai_endpoint: str = ""  # https://<resource>.openai.azure.com/
    azure_openai_api_key: str = ""
    azure_openai_api_version: str = "2024-10-21"

    # Model IDs (Azure: deployment names). Blank = the provider default in DEFAULT_MODELS.
    llm_model: str = ""  # payslip extraction (needs vision + PDF + structured outputs)
    llm_explain_model: str = ""  # short customer explanations (cheaper)
    # Per-attempt HTTP timeouts. The SDK retries up to LLM_MAX_RETRIES times, so the worst case is timeout x (retries + 1).
    llm_timeout_s: float = 25.0  # extraction
    llm_explain_timeout_s: float = 8.0  # explanations
    # Overall per-request deadlines enforced by the service. After these, the rules / template result is returned.
    llm_extract_deadline_s: float = 50.0
    llm_explain_deadline_s: float = 20.0
    # Rules results that were used because the model failed are cached briefly, so the core API's retry
    # job does not bill the model again. Successful model results use cache_ttl_s.
    llm_fallback_cache_ttl_s: int = 600
    # Extraction output cap. Claude Sonnet / Opus 5.5 think adaptively by default and thinking
    # counts toward max_tokens, so leave room beyond the ~400-token JSON reply.
    llm_max_tokens: int = 4096
    llm_explain_max_tokens: int = 400  # explanation cap (raise if LLM_EXPLAIN_MODEL is a thinking model)
    llm_max_retries: int = 1  # SDK retries (connection errors, 408/409/429/5xx/529) before we fall back
    # OpenAI/Azure only: send scanned PDFs as a `file` content part (Claude always gets the PDF itself).
    llm_pdf_file_input: bool = True

    redis_url: str = "redis://localhost:6379/1"
    cache_ttl_s: int = 30 * 24 * 3600
    max_file_mb: int = 10

    @property
    def has_credentials(self) -> bool:
        if self.llm_provider == "anthropic":
            return bool(self.anthropic_api_key)
        if self.llm_provider == "openai":
            return bool(self.openai_api_key)
        if self.llm_provider == "azure":
            return bool(self.azure_openai_endpoint and self.azure_openai_api_key and self.azure_openai_api_version)
        return False

    @property
    def llm_enabled(self) -> bool:
        return self.llm_provider != "none" and self.has_credentials

    @model_validator(mode="after")
    def _resolve_and_validate(self) -> Settings:
        model, explain_model = DEFAULT_MODELS[self.llm_provider]
        self.llm_model = self.llm_model or model
        self.llm_explain_model = self.llm_explain_model or explain_model
        if self.llm_provider != "none" and not self.has_credentials:
            key = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY"}.get(
                self.llm_provider, "AZURE_OPENAI_ENDPOINT / AZURE_OPENAI_API_KEY"
            )
            if self.environment in STRICT_ENVIRONMENTS:
                raise ValueError(f"LLM_PROVIDER={self.llm_provider} requires {key} in {self.environment} (or set LLM_PROVIDER=none)")
            log.warning("LLM_PROVIDER=%s but %s is not set; running without a model (as LLM_PROVIDER=none)", self.llm_provider, key)
        self._check_sdk_logging()
        self._check_time_budget()
        self._check_deployment()
        return self

    def _check_deployment(self) -> None:
        if self.environment not in STRICT_ENVIRONMENTS:
            return
        if self.service_token == "dev-llm-token" or len(self.service_token) < 32:
            raise ValueError("SERVICE_TOKEN must be a long random value in staging and production")
        if not self.redis_url.startswith("rediss://"):
            raise ValueError("REDIS_URL must use TLS (rediss://) in staging and production")

    def _problem(self, message: str) -> None:
        if self.environment in STRICT_ENVIRONMENTS:
            raise ValueError(message)
        log.warning(message)

    def _check_sdk_logging(self) -> None:
        if bad := sdk_log_env_problems():
            self._problem(
                f"{', '.join(bad)} makes the model SDK log request bodies (base64 payslips, prompts); "
                f"unset it in {self.environment} (SDK debug/info records are dropped regardless)"
            )

    def _check_time_budget(self) -> None:
        attempts = max(0, self.llm_max_retries) + 1
        for op, timeout, deadline in (
            ("extract", self.llm_timeout_s, self.llm_extract_deadline_s),
            ("explain", self.llm_explain_timeout_s, self.llm_explain_deadline_s),
        ):
            names = ("LLM_TIMEOUT_S", "LLM_EXTRACT_DEADLINE_S") if op == "extract" else ("LLM_EXPLAIN_TIMEOUT_S", "LLM_EXPLAIN_DEADLINE_S")
            if timeout <= 0 or deadline <= 0:
                self._problem(f"{names[0]} and {names[1]} must be positive")
            elif timeout * attempts > deadline:
                self._problem(
                    f"{names[0]}={timeout:g} x {attempts} attempts (LLM_MAX_RETRIES={self.llm_max_retries}) exceeds {names[1]}={deadline:g}"
                )
            if deadline >= CALLER_LIMITS_S[op]:
                self._problem(f"{names[1]}={deadline:g} must be below the core API's {CALLER_LIMITS_S[op]:g} s {op} timeout")


@lru_cache
def get_settings() -> Settings:
    from app.aws_secrets import load_into_environment

    load_into_environment()  # AWS: LUMIO_SECRETS_ARNS (ANTHROPIC_API_KEY, SERVICE_TOKEN, REDIS_URL); never logged
    return Settings()
