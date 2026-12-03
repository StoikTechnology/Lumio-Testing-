"""
PostgreSQL schema — the system of record for Lumio and the Aion (Anika workplace)
staff workspace, which reads the same tables through the staff API.

Personal data is stored sealed (AES-256-GCM, app/core/security.py): columns ending
in `_sealed` hold ciphertext. Everything else is operational metadata that is safe
for dashboards and support.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    type_annotation_map = {dict[str, Any]: JSONB, list[Any]: JSONB}


class Timestamped:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Application(Timestamped, Base):
    __tablename__ = "applications"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64))
    # Customer-facing lifecycle: draft · submitted · withdrawn
    status: Mapped[str] = mapped_column(String(24), default="draft", index=True)
    channel: Mapped[str] = mapped_column(String(32), default="lumio-web")
    loan_use: Mapped[str | None] = mapped_column(String(16))
    product: Mapped[str | None] = mapped_column(String(32))
    current_screen: Mapped[str | None] = mapped_column(String(32))

    # Latest journey state exactly as the customer entered it (wire format), sealed.
    state_version: Mapped[int] = mapped_column(Integer, default=0)
    state_sealed: Mapped[str | None] = mapped_column(Text)

    # Latest engine result summary (no personal data) for dashboards.
    assessment_summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    credit_score_band: Mapped[str | None] = mapped_column(String(24))
    # Verified bank data (open-banking provider or staff) — the customer's own claim is never used.
    bank_connected: Mapped[bool] = mapped_column(Boolean, default=False)
    bank_conduct: Mapped[str | None] = mapped_column(String(24))
    # The open banking consent behind bank_connected (provider, consent ref, institutions, months, status), sealed.
    bank_sealed: Mapped[str | None] = mapped_column(Text)
    # Create account: the email and mobile the customer verified with a code (sealed), and when.
    contact_sealed: Mapped[str | None] = mapped_column(Text)
    contact_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Digital currency security: connections, pledges, declaration (app/services/collateral.py), sealed.
    collateral_sealed: Mapped[str | None] = mapped_column(Text)
    # Identity checks (KYC for each person, KYB for the business) with OrigoID (app/services/identity.py), sealed.
    identity_sealed: Mapped[str | None] = mapped_column(Text)
    # The customer dashboard account that owns this application (app/services/members.py).
    member_id: Mapped[str | None] = mapped_column(ForeignKey("members.id", ondelete="SET NULL"), index=True)
    selected_lender_id: Mapped[str | None] = mapped_column(String(64))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Credit queue (Aion workspace): new → in_review ⇄ more_info → approved | declined; approved → settled;
    # withdrawn from any non-final stage. NULL until submitted. Transitions: app/services/workflow.py.
    stage: Mapped[str | None] = mapped_column(String(16), index=True)
    stage_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    assignee: Mapped[str | None] = mapped_column(String(128))
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    sections: Mapped[list[Section]] = relationship(back_populates="application", cascade="all, delete-orphan", lazy="selectin")
    parties: Mapped[list[Party]] = relationship(back_populates="application", cascade="all, delete-orphan", lazy="selectin")


class Section(Base):
    """One application data section (contracts/api/README.md section map), versioned.
    A new version only when the data changes; every save is recorded in the audit trail."""

    __tablename__ = "sections"

    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), primary_key=True)
    key: Mapped[str] = mapped_column(String(48), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    schema_version: Mapped[str] = mapped_column(String(16))
    data_hash: Mapped[str] = mapped_column(String(64))
    data_sealed: Mapped[str] = mapped_column(Text)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    application: Mapped[Application] = relationship(back_populates="sections")


class Party(Timestamped, Base):
    """A director/guarantor or joint applicant who completes their own private profile."""

    __tablename__ = "parties"

    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), primary_key=True)
    ref: Mapped[str] = mapped_column(String(64), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))  # director · joint
    contact_sealed: Mapped[str] = mapped_column(Text)  # {name, email, mobile}
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    token_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), default="invited")  # invited · opened · in_progress · completed
    progress: Mapped[int] = mapped_column(Integer, default=0)
    # Non-sensitive flags the main applicant's assessment may use (homeowner, residency, age, consents).
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    state_sealed: Mapped[str | None] = mapped_column(Text)
    state_version: Mapped[int] = mapped_column(Integer, default=0)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # On completion: this person's own applicant.* + consents sections (list of section envelopes), sealed.
    sections_sealed: Mapped[str | None] = mapped_column(Text)
    # Second factor: the link (email) alone can't open the portal — a one-time code (SMS) is also needed.
    otp_hash: Mapped[str | None] = mapped_column(String(64))
    otp_attempts: Mapped[int] = mapped_column(Integer, default=0)
    session_hash: Mapped[str | None] = mapped_column(String(64))
    session_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    application: Mapped[Application] = relationship(back_populates="parties")


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    party_ref: Mapped[str | None] = mapped_column(String(64))
    kind: Mapped[str] = mapped_column(String(32))  # payslip · partner-payslip · bank-statement · id · other
    owner: Mapped[str] = mapped_column(String(16), default="primary")
    file_name: Mapped[str | None] = mapped_column(String(255))
    content_type: Mapped[str | None] = mapped_column(String(128))
    size: Mapped[int] = mapped_column(Integer, default=0)
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(Text)
    extraction_status: Mapped[str | None] = mapped_column(String(24))  # extracted · needs_review · failed · skipped
    extracted_sealed: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CreditReport(Base):
    __tablename__ = "credit_reports"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    bureau: Mapped[str] = mapped_column(String(64))
    enquiry_type: Mapped[str] = mapped_column(String(24))
    score_band: Mapped[str] = mapped_column(String(24))
    report_ref: Mapped[str] = mapped_column(String(64))
    report_sealed: Mapped[str] = mapped_column(Text)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AssessmentRecord(Base):
    """Engine results. kind='submit' is the decision of record for the submitted application."""

    __tablename__ = "assessments"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))  # screen · submit · staff
    state_version: Mapped[int] = mapped_column(Integer)
    policy_version: Mapped[str] = mapped_column(String(128))
    rate_policy_version: Mapped[str | None] = mapped_column(String(64))
    input_hash: Mapped[str] = mapped_column(String(64))
    summary: Mapped[dict[str, Any]] = mapped_column(JSONB)
    result_sealed: Mapped[str] = mapped_column(Text)
    duration_ms: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Job(Base):
    """Internal background job (party notifications, deferred payslip extraction).
    Written in the same transaction as the change; claimed by `python -m app.worker`
    with FOR UPDATE SKIP LOCKED, retried with backoff, then parked as dead."""

    __tablename__ = "jobs"
    __table_args__ = (Index("ix_jobs_due", "status", "next_at"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    kind: Mapped[str] = mapped_column(String(32))  # notify · extract_document
    application_id: Mapped[str | None] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    ref: Mapped[str | None] = mapped_column(String(64))
    payload_sealed: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(12), default="pending")  # pending · done · dead
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=10)
    next_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ApplicationNote(Base):
    """Internal credit-team note. Staff only — never returned by customer or portal endpoints."""

    __tablename__ = "application_notes"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    author: Mapped[str] = mapped_column(String(128))
    body_sealed: Mapped[str] = mapped_column(Text)  # notes can mention personal details, so sealed like everything else
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    application_id: Mapped[str | None] = mapped_column(String(32), index=True)
    actor: Mapped[str] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(64))
    ref: Mapped[str | None] = mapped_column(String(64))
    result: Mapped[str | None] = mapped_column(String(64))
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONB)  # masked — never raw personal data
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class PricingControls(Base):
    """Manager pricing controls applied to every lender (singleton row id=1)."""

    __tablename__ = "pricing_controls"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    brokerage: Mapped[float] = mapped_column(Float, default=990)
    rate_flex: Mapped[float] = mapped_column(Float, default=0)
    brokerage_locked: Mapped[bool] = mapped_column(Boolean, default=False)
    rate_flex_locked: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_by: Mapped[str | None] = mapped_column(String(128))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class QuoteLog(Base):
    """Actual lender quotes vs predicted rates — calibrates the rate predictor."""

    __tablename__ = "quote_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(160), index=True)
    lender: Mapped[str] = mapped_column(String(64))
    predicted: Mapped[float] = mapped_column(Float)
    actual: Mapped[float] = mapped_column(Float)
    grade: Mapped[str | None] = mapped_column(String(4))
    application_id: Mapped[str | None] = mapped_column(String(32))
    recorded_by: Mapped[str | None] = mapped_column(String(128))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Member(Timestamped, Base):
    """A customer dashboard account. Contact details are sealed; lookups use keyed hashes (HMAC with a
    key derived from DATA_KEYS), so an email or mobile can be found without being stored in the clear."""

    __tablename__ = "members"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    email_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    mobile_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    contact_sealed: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="active")
    last_sign_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MemberSession(Base):
    """A signed-in dashboard session. Only the token's hash is stored; it expires and can be revoked."""

    __tablename__ = "member_sessions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    member_id: Mapped[str] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
