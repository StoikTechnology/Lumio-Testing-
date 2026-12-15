"""Runtime configuration (environment variables; see services/api/.env.example)."""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "staging", "production"] = "development"
    log_level: str = "INFO"
    # Wall-clock zone for "today" in the engines (ages, FY start, payslip recency).
    timezone: str = "Australia/Sydney"

    database_url: str = "postgresql+asyncpg://lumio:lumio@localhost:5432/lumio"
    redis_url: str = "redis://localhost:6379/0"

    # AES-256-GCM keys for personal data at rest: "kid:hex64,kid:hex64". The FIRST key encrypts;
    # all keys decrypt, so rotation is: prepend a new key, re-seal in the background, drop the old.
    data_keys: str = Field(default="", alias="DATA_KEYS")

    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173", "http://localhost:4173"]  # comma-separated in env

    # Background job queue (Postgres table `jobs`, processed by `python -m app.worker`)
    jobs_poll_s: float = 1.0
    jobs_batch: int = 20
    jobs_max_attempts: int = 10

    # Credit bureau
    bureau_provider: Literal["simulated", "equifax"] = "simulated"
    equifax_base_url: str = ""
    equifax_client_id: str = ""
    equifax_client_secret: str = ""

    # Python LLM service (services/llm)
    llm_service_url: str = "http://localhost:8090"
    llm_service_token: str = "dev-llm-token"

    # Australian Business Register web services GUID (free from https://abr.business.gov.au/Tools/WebServices).
    # The API verifies every ABN server-side; without it ABNs stay unverified (development and
    # test fall back to a fictional demo register, never production).
    abr_guid: str = ""

    # Document storage
    storage_backend: Literal["local", "s3"] = "local"
    storage_dir: str = "/tmp/lumio-documents"
    s3_bucket: str = ""
    s3_region: str = "ap-southeast-2"
    max_upload_mb: int = 10

    # Staff access. Production: put the API behind your identity provider (OIDC) and map
    # roles from the token; this static list is for development and service accounts.
    # Format: "token:name:role,token:name:role" with role in {broker, manager, admin}.
    staff_tokens: str = "dev-staff-token:Dev Broker:manager"

    # Party (director / joint applicant) invite links
    portal_base_url: str = "http://localhost:5173"
    party_link_ttl_days: int = 7

    # Email and SMS delivery (app/services/notify.py). "log" writes messages to the log (development and
    # test only); production refuses to send until a real provider adapter is configured here.
    notify_provider: Literal["log", "aws"] = "log"

    # Open banking (app/services/bank_provider.py). "simulated" (development, test and the demo) marks a
    # bank as connected with no real bank data and says so on screen; it is refused in production.
    # "openbanking": an accredited CDR data recipient / intermediary (consent link + read only data).
    bank_provider: Literal["simulated", "openbanking"] = "simulated"
    bank_provider_url: str = ""
    bank_provider_client_id: str = ""
    bank_provider_client_secret: str = ""
    # Where the provider sends the customer back after they approve sharing (the journey's origin).
    bank_return_url: str = "http://localhost:5173"

    # ── AWS (serverless deployment; infra/aws) ───────────────────────────────
    aws_region: str = "ap-southeast-2"
    # Secrets Manager ARNs read once at cold start (app/core/secrets.py): JSON objects whose keys are these
    # settings' environment names (DATA_KEYS, DATABASE_URL, …). Comma-separated; later ones win.
    secrets_arns: str = Field(default="", alias="LUMIO_SECRETS_ARNS")
    # CloudFront adds this header to every request it forwards to the API; anything else is refused in
    # staging and production, so the API can't be reached around the WAF. Rotate by listing two values.
    origin_verify_secrets: str = ""
    # Where the real client address comes from. "peer" (local, tests), or a header that the edge sets and
    # the client can't forge: "x-lumio-client-ip" (a CloudFront function overwrites it with the viewer's
    # address) or "cloudfront-viewer-address". Only trusted together with origin verify.
    client_ip_header: str = "peer"
    # Aurora IAM database authentication: DATABASE_URL names a user with no password (lumio_app) and each
    # connection uses a 15 minute IAM token from the function's role.
    database_iam_auth: bool = False
    # Migrations only: the cluster's own admin secret (RDS manages and rotates it). Its username and
    # password replace those in DATABASE_URL for `alembic upgrade head` and the app user's grants.
    database_admin_secret_arn: str = ""
    # Database connections: Lambda runs one request at a time per container, so keep the pool small.
    db_pool_size: int = 10
    db_max_overflow: int = 20
    # Payslip extraction during the upload request (False on Lambda: API Gateway allows 30 s, so the
    # upload is answered "queued" and the worker extracts; the journey polls).
    extract_inline: bool = True
    # The job queue's wake-up: an SQS queue the worker Lambda listens to. Empty = the polling worker.
    jobs_queue_url: str = ""
    # Direct-to-S3 uploads (POST /v1/applications/{id}/documents/uploads): a presigned POST, valid this long.
    upload_url_ttl_s: int = 300
    # Anika LLM service on a Lambda function URL with AWS_IAM auth: requests are SigV4-signed.
    llm_service_sigv4: bool = False

    # ── Staff sign-in (OIDC, e.g. the Cognito user pool in infra/aws) ───────────────
    # When set, /v1/staff/* accepts only ID tokens from this issuer (RS256, JWKS), and STAFF_TOKENS is ignored.
    staff_oidc_issuer: str = ""
    staff_oidc_audience: str = ""
    staff_oidc_groups_claim: str = "cognito:groups"
    # The group that grants each role ("lumio-broker", …). The highest role a user holds wins.
    staff_oidc_role_groups: str = "broker:lumio-broker,manager:lumio-manager,admin:lumio-admin"
    # Office and VPN networks (comma-separated CIDRs) allowed to use /v1/staff/*. The WAF checks this too;
    # this is the second check, in case a path ever slips past the edge rule. Blank: no address check.
    staff_allowed_cidrs: str = ""

    # ── Email and SMS on AWS (NOTIFY_PROVIDER=aws) ─────────────────────────
    ses_from_address: str = ""
    ses_configuration_set: str = ""
    sns_sender_id: str = "LumioFin"

    # ── Member accounts (customer dashboard) ───────────────────────────────
    # 32 random bytes (hex) for the keyed hashes that find a member by email or mobile. Separate from
    # DATA_KEYS so data keys can rotate without breaking lookups. Development derives one from DATA_KEYS.
    lookup_key: str = ""
    member_session_hours: int = 12
    rate_limit_member_code: int = 10
    dashboard_url: str = "http://localhost:3000"

    # ── Identity checks (KYC / KYB) with OrigoID ───────────────────────────
    # "simulated" (development, test, demo) passes every check without contacting anyone; refused in production.
    identity_provider: Literal["simulated", "origoid"] = "simulated"
    origoid_api_url: str = ""
    origoid_api_key: str = ""
    origoid_webhook_secret: str = ""

    # ── Digital currency security (read only exchange and wallet data) ──────────
    # "simulated" (development, test, demo) returns sample holdings at fixed prices; refused in production.
    collateral_provider: Literal["simulated", "live"] = "simulated"
    # Live: the providers whose adapters are switched on (app/services/collateral.py); the rest are hidden.
    collateral_live_providers: str = "wallet,binance,revolut,cmc"
    collateral_esplora_url: str = "https://blockstream.info/api"
    etherscan_api_key: str = ""

    # Rate limits (per IP, per minute)
    rate_limit_create: int = 20
    rate_limit_estimate: int = 300  # live estimates while typing (debounced, cached)
    rate_limit_journey: int = 240
    rate_limit_account_code: int = 10  # verification code sends and checks (also limited per application)
    rate_limit_address_suggest: int = 30
    rate_limit_address_details: int = 15
    rate_limit_address_suggest_global: int = 200
    rate_limit_address_details_global: int = 100

    # Address lookup (Google Places API New). No key: lookups answer 503 and the customer types the address.
    google_maps_api_key: str = ""
    address_max_concurrency: int = 30
    address_circuit_failures: int = 5
    address_circuit_window_s: int = 30
    address_circuit_open_s: int = 30

    # Engine result cache (Redis, keyed by a hash of the hardened state + engine/policy versions;
    # the hardened state includes the server pricing controls and quote log)
    assessment_cache_ttl_s: int = 900
    # Live estimates while the customer types (POST /v1/estimate, /v1/applications/{id}/estimate, /v1/staff/assess)
    estimate_cache_ttl_s: int = 120

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split(cls, v: object) -> object:
        return [s.strip() for s in v.split(",") if s.strip()] if isinstance(v, str) else v

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def is_deployed(self) -> bool:
        """Staging and production: real infrastructure, real customers' data or a copy of the setup."""
        return self.environment in ("staging", "production")

    def lookup_key_bytes(self) -> bytes:
        if self.lookup_key:
            return bytes.fromhex(self.lookup_key)
        import hashlib

        return hashlib.sha256(b"lumio-lookup:" + (self.data_keys or "dev").encode()).digest()

    def deployment_problems(self) -> list[str]:
        """Settings that must never reach a deployed environment. The API refuses to start with any of them."""
        if not self.is_deployed:
            return []
        out: list[str] = []
        keys = [k for k in self.data_keys.split(",") if k.strip()]
        if not keys:
            out.append("DATA_KEYS is empty")
        for k in keys:
            kid, _, hexkey = k.strip().partition(":")
            if not kid or len(hexkey) != 64 or hexkey in ("11" * 32, "22" * 32):
                out.append("DATA_KEYS has a key that isn't 32 random bytes in hex")
        if not self.database_url.startswith("postgresql+asyncpg://") or "localhost" in self.database_url:
            out.append("DATABASE_URL must point at the managed database")
        elif "ssl=require" not in self.database_url and "sslmode=require" not in self.database_url:
            out.append("DATABASE_URL must require TLS (ssl=require)")
        if len(self.lookup_key) != 64:
            out.append("LOOKUP_KEY must be 32 random bytes in hex")
        if not self.redis_url.startswith("rediss://"):
            out.append("REDIS_URL must use TLS (rediss://)")
        if not self.cors_origins or any(not o.startswith("https://") or "localhost" in o for o in self.cors_origins):
            out.append("CORS_ORIGINS must be https origins only")
        if not [v for v in self.origin_verify_secrets.split(",") if len(v.strip()) >= 32]:
            out.append("ORIGIN_VERIFY_SECRETS must hold at least one secret of 32 characters or more")
        if self.client_ip_header == "peer":
            out.append("CLIENT_IP_HEADER must name the edge's client address header")
        if self.storage_backend != "s3" or not self.s3_bucket:
            out.append("STORAGE_BACKEND must be s3 with S3_BUCKET set")
        if not self.staff_oidc_issuer.startswith("https://") or not self.staff_oidc_audience:
            out.append("Staff sign-in must use OIDC (STAFF_OIDC_ISSUER and STAFF_OIDC_AUDIENCE)")
        if self.llm_service_token in ("", "dev-llm-token") or len(self.llm_service_token) < 32:
            out.append("LLM_SERVICE_TOKEN must be a long random value")
        if not self.portal_base_url.startswith("https://") or not self.bank_return_url.startswith("https://"):
            out.append("PORTAL_BASE_URL and BANK_RETURN_URL must be https")
        if self.is_production:
            if self.notify_provider != "aws" or not self.ses_from_address:
                out.append("Production needs NOTIFY_PROVIDER=aws and SES_FROM_ADDRESS")
            if not self.abr_guid:
                out.append("Production needs ABR_GUID")
            for name, value in (("BUREAU_PROVIDER", self.bureau_provider), ("BANK_PROVIDER", self.bank_provider),
                                ("IDENTITY_PROVIDER", self.identity_provider), ("COLLATERAL_PROVIDER", self.collateral_provider)):
                if value == "simulated":
                    out.append(f"{name} can't be simulated in production")
            if self.identity_provider == "origoid" and not (self.origoid_api_url.startswith("https://") and self.origoid_api_key
                                                            and len(self.origoid_webhook_secret) >= 32):
                out.append("OrigoID needs ORIGOID_API_URL (https), ORIGOID_API_KEY and a 32+ character ORIGOID_WEBHOOK_SECRET")
        return out


@lru_cache
def get_settings() -> Settings:
    from app.core.aws_secrets import load_into_environment

    load_into_environment()
    return Settings()
