/**
 * LUMIO API — request / response shapes (services/api, FastAPI).
 * ─────────────────────────────────────────────────────────────────────────────
 * The wire types come from the API's OpenAPI contract:
 *
 *   services/api/app/api/schemas/*.py  (Pydantic response models)
 *     → contracts/api/openapi.json     (services/api/scripts/export_openapi.py)
 *     → ./api.gen.ts                   (npm run api:types — generated, never edit)
 *     → this file                      (aliases + engine-typed overrides)
 *
 * The API types some engine payloads (the full staff assessment, journey state,
 * document extraction) as open JSON objects; where the
 * browser needs the shape it is overridden here with `Override<…>` using
 * src/types/assessment.ts. Browser-only sync state (snapshot(), log entries) is
 * hand-written at the bottom.
 */
import type { ApprovalBandId, Assessment } from '../../types/assessment';
import type { PayslipFields } from '../../types/journey';
import type { WireState } from '../wire';
import type { components } from './api.gen';

type Schemas = components['schemas'];
/** Replace some properties of a generated type with more precise (engine / browser) types. */
type Override<T, U> = Omit<T, keyof U> & U;

/* ── errors ──────────────────────────────────────────────────────────── */

/** Error envelope (app/core/errors.py) — returned by every error response; not part of the generated schemas. */
export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

/** 412 version_conflict details. */
export interface VersionConflictDetails {
  current: number;
}

/* ── shared ──────────────────────────────────────────────────────────── */

export type PartyKind = 'director' | 'joint';

/** Approval likelihood as the customer sees it: a band and a plain label (no percentage or basis). */
export type CustomerLikelihood = Override<Schemas['CustomerLikelihood'], { band: ApprovalBandId }>;
/** A priced lender match (Your matches) — explicit allow-list (customer_view._cards). */
export type CustomerLenderCard = Override<Schemas['CustomerLenderCard'], { likelihood: CustomerLikelihood | null }>;
/** A potential lender in Anika Live — explicit allow-list (customer_view._live). */
export type CustomerLiveLender = Override<Schemas['CustomerLiveLender'], { likelihood: CustomerLikelihood | null }>;
export type CustomerLiveSummary = Override<Schemas['CustomerLiveSummary'], { lenders: CustomerLiveLender[] }>;
export type CustomerHeadline = Schemas['CustomerHeadline'];

/** The customer's view of the API's decision-of-record assessment (journey.customer_view) — what
 * every journey screen reads (useApp().assessment). No internal policy detail: no policy-fit scores,
 * rate build-up, rule counts or pricing controls (the staff console reads the full `Assessment`). */
export type CustomerAssessment = Override<Schemas['CustomerAssessment'], {
  recommendation: Override<Schemas['CustomerRecommendation'], { status: Assessment['recommendation']['status'] | null }>;
  live: CustomerLiveSummary | null;
  cards: CustomerLenderCard[] | null;
  income: Override<Schemas['CustomerIncome'], { status: Assessment['income']['status'] | null }>;
}>;
export type CustomerProfile = Schemas['CustomerProfile'];
export type CustomerBusiness = Schemas['CustomerBusiness'];
export type CustomerServiceability = Schemas['CustomerServiceability'];
/** Repayment / comparison-rate estimate shown with the legal disclosure. */
export type RepaymentEstimate = Schemas['RepaymentEstimate'];
/** Today's lowest published rate on our panel for the product (app/services/market_rates.py). */
export type MarketLow = Schemas['MarketLow'];
/** A change the customer can try when no lender fits (the engine's what-if scenarios). */
export type CustomerWhatIf = Schemas['CustomerWhatIf'];

/** POST /v1/estimate and POST /v1/applications/{id}/estimate */
export type EstimateRequest = Override<Schemas['EstimateIn'], { state: WireState }>;

/* ── applications ────────────────────────────────────────────────────── */

/** POST /v1/applications */
export type CreateApplicationRequest = Schemas['CreateApplication'];
export type CreatedApplication = Schemas['ApplicationCreated'];

/** PUT /v1/applications/{id}/journey and PUT /v1/portal/journey */
export type JourneyRequest = Override<Schemas['JourneyIn'], { state: WireState }>;

/** Per-section result of a journey save (status is always "saved"). */
export type SectionResult = Schemas['SectionResult'];

/** Credit check summary — only the score band ever reaches the browser. */
export type CreditSummary = Schemas['CreditSummary'];

/** PUT /v1/applications/{id}/journey → 200 */
export type JourneySaveResponse = Override<Schemas['JourneySaveResponse'], { assessment: CustomerAssessment }>;

/** GET /v1/applications/{id}/journey — resume on another device. */
export type JourneySnapshot = Override<Schemas['JourneySnapshot'], { state: WireState | null }>;

/** POST /v1/applications/{id}/submit */
export type SubmitRequest = Schemas['SubmitIn'];
export type SubmitResponse = Override<Schemas['SubmitResponse'], { assessment: CustomerAssessment }>;

/** A section as saved in the system of record. */
export type SectionStatus = Schemas['SectionStatus'];
export type PartyStatus = Schemas['PartyStatus'];

/** GET /v1/applications/{id} — status only, no personal data. */
export type ApplicationStatusResponse = Schemas['ApplicationStatus'];

/** GET /v1/applications/{id}/anika/{topic} */
export type AnikaTopic = 'matches' | 'repayment' | 'next-steps';
export type AnikaExplanation = Schemas['AnikaExplanation'];

/* ── documents ───────────────────────────────────────────────────────── */

/** Anika payslip extraction result (LLM service), as stored on the document. */
export interface DocumentExtraction {
  status: string;
  fields?: Partial<Record<keyof PayslipFields, unknown>> & Record<string, unknown>;
  fieldConfidence?: Record<string, number>;
  confidence?: number;
  missing?: string[];
  warnings?: string[];
  method?: string;
}

/** POST /v1/applications/{id}/documents → 201 (documents.doc_view) */
export type DocumentView = Override<Schemas['DocumentView'], { extraction: DocumentExtraction | null }>;

/* ── account verification (Create account) and bank connection ────────── */

/** GET /v1/applications/{id}/account and POST …/account/verify */
export type AccountStatus = Schemas['AccountStatus'];
/** POST /v1/applications/{id}/account/codes (devCodes only in development and the demo) */
export type AccountCodesSent = Schemas['AccountCodesSent'];
export type AccountChannel = 'email' | 'mobile';
/** GET / POST …/bank/connect / DELETE /v1/applications/{id}/bank */
export type BankConnectionView = Schemas['BankConnectionView'];
export type BankInstitution = Schemas['BankInstitution'];

/* ── parties (directors / joint applicant) ───────────────────────────── */

/** POST /v1/applications/{id}/parties */
export type InvitePartyRequest = Override<Schemas['InviteIn'], { kind: PartyKind }>;
export type InvitePartyResponse = Schemas['InvitePartyResponse'];

/** GET /v1/portal/preview — before the one-time code. */
export type PortalPreview = Override<Schemas['PortalPreview'], { kind: PartyKind }>;

/** POST /v1/portal/verify */
export type PortalVerifyRequest = Schemas['VerifyIn'];
export type PortalVerifyResponse = Schemas['PortalVerifyResponse'];
/** "Send me a new code" on the portal's code screen (devCode in development only). */
export type PortalCodeResponse = Schemas['PortalCodeResponse'];

/** GET /v1/portal — the party's own context and saved answers (wire format, dates as strings). */
export type PortalContext = Override<Schemas['PortalContext'], { kind: PartyKind; state: WireState | null }>;

/** PUT /v1/portal/journey → 200 */
export type PortalSaveResponse = Schemas['PortalSaveResponse'];

/* ── staff workspace (Aion) — /v1/staff/* ────────────────────────────── */

export type StaffQueueItem = Schemas['StaffQueueItem'];
export type StaffWorkflow = Schemas['Workflow'];
export type StaffSection = Schemas['StaffSection'];
export type StaffJob = Schemas['JobView'];
export type StaffApplicationDetail = Override<Schemas['StaffApplicationDetail'], {
  state: WireState | null;
  assessment: Assessment | null;
  documents: DocumentView[];
}>;

/** POST /v1/staff/assess — the full assessment (console) plus exactly what the customer sees. */
export type StaffAssessRequest = Override<Schemas['AssessIn'], { state: WireState }>;
export type StaffWhatIf = Schemas['WhatIf'];
export type StaffAssessResponse = Override<Schemas['StaffAssessResponse'], { assessment: Assessment; customer: CustomerAssessment }>;
export type PricingControlsView = Schemas['PricingControlsWithLimits'];
export type PricingControlsSaved = Schemas['PricingControls'];
export type PricingControlsUpdate = Schemas['PricingIn'];
export type QuoteLogView = Schemas['QuoteLog'];
export type QuoteRequest = Schemas['QuoteIn'];

/* ── reference data computed by the engines — /v1/reference/* ────────── */
export type PanelLenders = Schemas['PanelLenders'];
export type AionSections = Schemas['AionSections'];

/* ── browser-side sync state (client.ts snapshot) ────────────────────── */

/** Save indicator: idle · syncing (saving) · saved · retrying · error (couldn't save). */
export type SyncStatus = 'idle' | 'syncing' | 'saved' | 'retrying' | 'error';
export type LogStatus = 'ok' | 'warn' | 'error';

export interface SyncLogEntry {
  at: string;
  op: string;
  ref: string | null | undefined;
  status: LogStatus;
  message: string;
}

/** A section as shown in the staff console — saved in the system of record (Aion). */
export interface SyncedSection {
  label?: string;
  version?: number;
  status?: SectionStatus['status'];
  changed?: boolean;
  /** When this version was saved (server time). */
  savedAt?: string | null;
  error?: string | null;
}

export interface SyncedParty {
  kind: string;
  status: string;
  progress: number;
}

/** Section result as applied to the sync state (journey save responses). */
export type SectionUpdate = Pick<SectionResult, 'key' | 'version' | 'changed' | 'status'> & {
  label?: string;
  savedAt?: string | null;
};

export interface SyncState {
  applicationId: string | null;
  token: string | null;
  stateVersion: number | null;
  status: SyncStatus;
  sections: Record<string, SyncedSection>;
  parties: Record<string, SyncedParty>;
  log: SyncLogEntry[];
  creditBand: string | null;
  /** Application status from the API: draft · submitted · withdrawn. */
  applicationStatus: string | null;
  submitted: boolean;
  submittedAt: string | null;
  missing: unknown;
  /** The chosen lender's estimate when the application was submitted (the Dashboard explains later changes). */
  submittedOffer: SubmittedOffer | null;
}

/** What the customer chose on Your matches, as the API estimated it at submission. */
export interface SubmittedOffer {
  lenderId: string;
  displayName: string;
  weekly: number;
  rate: string;
  comp: string;
}

/** What subscribe() / useLumioSync() deliver. */
export type SyncSnapshot = SyncState;

/** inviteParty() result (API mode). */
export interface PartyInvite {
  token: string | null;
  link: string | null;
  code: string | null;
  expiresAt: string;
}
