"""Responses for app/api/v1/applications.py (customer journey, resume-token authenticated)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from app.api.schemas import Out
from app.api.schemas.estimate import CustomerAssessment


class ApplicationCreated(Out):
    applicationId: str
    resumeToken: str = Field(description="Bearer token for every later call. Shown once; only its hash is stored.")


class CreditBand(Out):
    scoreBand: str


class SectionStatus(Out):
    """A journey section as saved in the system of record (Aion)."""

    label: str
    version: int
    status: Literal["saved"]
    savedAt: str | None = Field(description="ISO timestamp this version was saved")


class PartyStatus(Out):
    ref: str = Field(description="Director id from the journey, or 'joint'")
    kind: str = Field(description="director | joint")
    status: str = Field(description="invited | opened | in_progress | completed")
    progress: int = Field(description="Percent of the private profile completed")


class ApplicationStatus(Out):
    """GET /v1/applications/{id} — status and saved sections; no personal data."""

    applicationId: str
    status: str = Field(description="draft | submitted | withdrawn")
    stateVersion: int
    currentScreen: str | None
    submittedAt: str | None
    credit: CreditBand | None
    sections: dict[str, SectionStatus] = Field(description="Saved sections by key (e.g. applicant.personal)")
    parties: list[PartyStatus]


class JourneySnapshot(Out):
    stateVersion: int
    currentScreen: str | None
    state: dict[str, Any] | None = Field(description="Saved journey state in wire format (apps/web/src/integrations/wire.ts)")


class SectionResult(Out):
    """One section written by a journey save (journey.upsert_section)."""

    key: str
    label: str
    version: int
    changed: bool = Field(description="False when the data matched the saved version (no new version)")
    status: Literal["saved"]


class CreditSummary(Out):
    """Credit check summary — only the score band ever reaches the browser."""

    status: Literal["completed"]
    scoreBand: str
    enquiryType: str
    bureau: str


class JourneySaveResponse(Out):
    stateVersion: int
    sections: list[SectionResult]
    credit: CreditSummary | None = Field(description="Present after the privacy screen once the credit file was pulled")
    assessment: CustomerAssessment


class SubmitResponse(Out):
    status: Literal["submitted"]
    decisionRecord: int = Field(description="Id of the stored decision-of-record assessment")
    assessment: CustomerAssessment


class AnikaExplanation(Out):
    text: str
    method: str = Field(description="llm | template")
    model: str | None = Field(default=None, description="LLM model/deployment (only when method is llm)")
