"""Responses for app/api/v1/staff.py — the Aion (Anika workplace) staff workspace."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from app.api.schemas import Number, Out
from app.api.schemas.documents import DocumentView
from app.api.schemas.estimate import CustomerAssessment


class AssessmentSummary(Out):
    """Assessment summary for dashboards (journey.summary) — no personal data."""

    status: str | None
    grade: str | None
    matches: int
    panel: int
    bestLender: str | None
    bestRate: Number | None
    policyVersion: str | None
    durationMs: Number


class StaffQueueItem(Out):
    applicationId: str
    status: str
    stage: str | None = Field(description="Credit-queue stage (null until submitted)")
    stageChangedAt: str | None
    assignee: str | None
    assignedAt: str | None
    loanUse: str | None
    product: str | None
    selectedLenderId: str | None
    currentScreen: str | None
    createdAt: str
    submittedAt: str | None
    updatedAt: str
    assessment: AssessmentSummary | None
    creditBand: str | None


class Workflow(Out):
    stage: str | None
    stageChangedAt: str | None
    assignee: str | None
    assignedAt: str | None
    allowedStages: list[str] = Field(description="Stages this application may move to next")


class StaffSection(Out):
    key: str
    label: str
    version: int
    schemaVersion: str
    status: Literal["saved"]
    savedAt: str | None
    data: dict[str, Any] = Field(description="Section data (app/aion/schema.py)")
    preview: dict[str, Any] = Field(description="The same data with personal details masked (schema.mask_pii) — for on-screen review")


class StaffParty(Out):
    ref: str
    kind: str
    status: str
    progress: int
    summary: dict[str, Any] | None
    contact: dict[str, Any] = Field(description="name, email, mobile")
    expiresAt: str
    completedAt: str | None
    sections: list[dict[str, Any]] = Field(description="This person's own applicant.* and consents sections")


class BankStatus(Out):
    connected: bool
    conduct: str | None = Field(description="clean | dishonours | gambling")


class JobView(Out):
    """Operational view of a background job — never the payload."""

    id: str
    kind: str
    applicationId: str | None
    ref: str | None
    status: str = Field(description="pending | done | dead")
    attempts: int
    maxAttempts: int
    nextAt: str | None
    error: str | None
    createdAt: str | None
    doneAt: str | None


class AuditEntry(Out):
    at: str
    actor: str
    action: str
    ref: str | None
    result: str | None
    detail: dict[str, Any] | None


class DecisionSummary(Out):
    id: int
    kind: str = Field(description="screen | submit (the decision of record)")
    stateVersion: int
    policyVersion: str
    summary: AssessmentSummary
    createdAt: str


class StaffApplicationDetail(Out):
    applicationId: str
    status: str
    stateVersion: int
    currentScreen: str | None
    submittedAt: str | None
    workflow: Workflow
    state: dict[str, Any] | None = Field(description="Journey state in wire format")
    assessment: dict[str, Any] | None = Field(description="Full live Python assessment (engine Assessment)")
    sections: list[StaffSection]
    parties: list[StaffParty]
    documents: list[DocumentView]
    credit: dict[str, Any] | None = Field(description="Latest credit report")
    bank: BankStatus
    jobs: list[JobView]
    audit: list[AuditEntry]
    decisions: list[DecisionSummary]


class DecisionRecord(Out):
    id: int
    applicationId: str
    kind: str
    policyVersion: str
    ratePolicyVersion: str | None
    inputHash: str
    createdAt: str
    result: dict[str, Any] = Field(description="The stored engine Assessment")


class StaffAssessResponse(Out):
    durationMs: Number = Field(description="Engine time (0 when served from the cache)")
    cached: bool
    assessment: dict[str, Any] = Field(description="Full Python engine Assessment (app/engine/assess.py)")
    customer: CustomerAssessment = Field(description="What the customer sees for the same run")


class PricingControls(Out):
    brokerage: Number
    rateFlex: Number
    brokerageLocked: bool
    rateFlexLocked: bool


class ControlLimit(Out):
    min: Number
    max: Number
    step: Number
    default: Number


class PricingLimits(Out):
    brokerage: ControlLimit
    rateFlex: ControlLimit
    flexBlockedGrades: list[str]


class PricingControlsWithLimits(PricingControls):
    limits: PricingLimits


class QuoteCreated(Out):
    id: int


class QuoteEntry(Out):
    id: int
    key: str
    lender: str
    predicted: Number
    actual: Number
    grade: str | None
    at: str


class QuoteLog(Out):
    count: int
    mae: Number | None = Field(description="Mean absolute error of predicted vs actual rates")
    items: list[QuoteEntry]


class Note(Out):
    id: int
    author: str
    body: str
    createdAt: str | None


class TimelineEvent(AuditEntry):
    id: int


class JobsOverview(Out):
    counts: dict[str, int] = Field(description="Job counts by status")
    items: list[JobView]
