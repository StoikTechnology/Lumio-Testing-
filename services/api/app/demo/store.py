"""The demo's system of record: plain in-memory records with the same fields as the API's tables
(app/db/models.py), minus the sealing (nothing leaves the browser tab and it's gone on reload)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class Section:
    key: str
    version: int
    schema_version: str
    data_hash: str
    data: dict[str, Any]
    received_at: datetime = field(default_factory=utcnow)


@dataclass
class Party:
    application_id: str
    ref: str
    kind: str
    contact: dict[str, Any]
    token_hash: str
    token_expires_at: datetime
    status: str = "invited"
    progress: int = 0
    summary: dict[str, Any] | None = None
    state: dict[str, Any] | None = None
    state_version: int = 0
    completed_at: datetime | None = None
    sections: list[dict[str, Any]] | None = None
    otp_hash: str | None = None
    otp_attempts: int = 0
    session_hash: str | None = None
    session_expires_at: datetime | None = None


@dataclass
class Application:
    id: str
    token_hash: str
    channel: str = "lumio-web"
    loan_use: str | None = None
    product: str | None = None
    status: str = "draft"
    current_screen: str | None = None
    state_version: int = 0
    state: dict[str, Any] | None = None
    assessment_summary: dict[str, Any] | None = None
    credit_score_band: str | None = None
    bank_connected: bool = False
    bank_conduct: str | None = None
    bank: dict[str, Any] | None = None  # the open banking consent (applications.bank_sealed)
    collateral: dict[str, Any] | None = None  # digital currency security (applications.collateral_sealed)
    contact: dict[str, Any] | None = None  # verified email and mobile (applications.contact_sealed)
    contact_verified_at: datetime | None = None
    selected_lender_id: str | None = None
    submitted_at: datetime | None = None
    stage: str | None = None
    stage_changed_at: datetime | None = None
    assignee: str | None = None
    assigned_at: datetime | None = None
    created_at: datetime = field(default_factory=utcnow)
    updated_at: datetime = field(default_factory=utcnow)
    sections: dict[str, Section] = field(default_factory=dict)
    parties: dict[str, Party] = field(default_factory=dict)


@dataclass
class Document:
    id: str
    application_id: str
    party_ref: str | None
    kind: str
    owner: str
    file_name: str | None
    content_type: str | None
    size: int
    sha256: str
    extraction_status: str | None = None
    extracted: dict[str, Any] | None = None
    created_at: datetime = field(default_factory=utcnow)


@dataclass
class CreditReport:
    id: str
    application_id: str
    report: dict[str, Any]
    retrieved_at: datetime = field(default_factory=utcnow)


@dataclass
class AssessmentRecord:
    id: int
    application_id: str
    kind: str
    state_version: int
    policy_version: str
    rate_policy_version: str | None
    input_hash: str
    summary: dict[str, Any]
    result: dict[str, Any]
    duration_ms: float
    created_at: datetime = field(default_factory=utcnow)


@dataclass
class Quote:
    id: int
    key: str
    lender: str
    predicted: float
    actual: float
    grade: str | None
    application_id: str | None
    recorded_by: str
    at: datetime = field(default_factory=utcnow)


@dataclass
class AuditEvent:
    id: int
    application_id: str | None
    actor: str
    action: str
    ref: str | None = None
    result: str | None = None
    detail: dict[str, Any] | None = None
    at: datetime = field(default_factory=utcnow)


@dataclass
class Store:
    applications: dict[str, Application] = field(default_factory=dict)
    documents: dict[str, Document] = field(default_factory=dict)
    credit_reports: list[CreditReport] = field(default_factory=list)
    records: list[AssessmentRecord] = field(default_factory=list)
    quotes: list[Quote] = field(default_factory=list)
    audit: list[AuditEvent] = field(default_factory=list)
    pricing: dict[str, Any] | None = None  # None: the defaults (no manager change yet)
    idempotent: dict[str, tuple[int, Any]] = field(default_factory=dict)
    # Create account codes (Redis in the API): application id → code record, and wrong attempts so far.
    account_codes: dict[str, dict[str, Any]] = field(default_factory=dict)
    account_attempts: dict[str, int] = field(default_factory=dict)
