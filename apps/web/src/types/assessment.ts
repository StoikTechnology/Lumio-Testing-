/**
 * ASSESSMENT TYPES — the engine result as the Lumio API returns it (JSON).
 *
 * The browser has no engines: every assessment comes from the Python engines in
 * services/api/app/engine (the decision of record).
 *
 *   • `Assessment`         the full staff assessment — POST /v1/staff/assess, the staff
 *                          application detail and decision records. Staff console only.
 *   • `CustomerAssessment` the customer's view of it (journey.customer_view) — every
 *                          journey screen, Anika Live, Your matches. Defined in
 *                          integrations/lumio/types.ts from the generated OpenAPI types.
 *
 * Shapes follow app/engine/assess.py `run_assessment()` after JSON serialisation:
 * dates are ISO strings and JavaScript-`undefined` members are simply absent.
 */

/* ── shared parts ───────────────────────────────────────────────────────── */

export type Decision = 'refer' | 'decline' | 'incomplete' | 'quote';
export type RecommendationStatus = 'conditional' | 'quote' | 'incomplete' | 'no_match';
export type ApprovalBandId = 'high' | 'medium' | 'low' | 'unlikely';
export type IncomeStatus = 'unverified' | 'verified' | 'variance' | 'mismatch';
export type IncomeCheckStatus = 'pass' | 'warn' | 'fail' | 'pending' | 'info';
export type RuleResult = 'pass' | 'fail' | 'review' | 'pending' | 'info';
export type LogLevel = 'info' | 'ok' | 'warn' | 'error';
export type DocPathId = 'low' | 'lite' | 'full';
export type BusinessServiceabilityMode = 'dscr' | 'lowdoc' | 'pending';

export interface Grade { id: string; max: number; label: string; action: string }
export interface ConfidenceBand { max: number; id: string; label: string }

/** Rules-based, uncalibrated approval likelihood (app/engine/pricing/approval_estimate.py). */
export interface ApprovalEstimate {
  pct: number;
  band: ApprovalBandId;
  label: string;
  basis: string;
  calibrated: false;
}

/** One existing debt, flattened from liability cards and real-estate links. */
export interface Liability {
  type: string;
  label: string;
  lender: string;
  balance: number;
  limit: number;
  monthly: number;
  rate: number;
  consolidate: boolean;
}

/* ── applicant profile ──────────────────────────────────────────────────── */

/** Payslip extraction as the engines hold it (dates as ISO strings). */
export interface AssessedPayslip {
  id?: string;
  documentId?: string;
  fileName?: string;
  status?: string;
  fields?: Record<string, string | number | null | undefined>;
  fieldConfidence?: Record<string, number>;
  confidence?: number;
  missing?: string[];
  warnings?: string[];
  method?: string;
}

export interface LoanProfile {
  product: string;
  productLabel: string;
  noun: string;
  kind: string;
  isAsset: boolean;
  isBusiness: boolean;
  matrixProduct: string | null;
  purpose?: string;
  purposeLabel?: string;
  price: number;
  deposit: number;
  amount: number;
  termMonths: number | null;
  secured: boolean;
  securityAssetType?: string | null;
  vehicleCondition?: string | null;
  purchaseType?: string | null;
  equipmentClass?: string | null;
  gstOnPurchase: boolean;
  vehicle: Record<string, unknown> | null;
  balloonPct: number;
  balloon: number;
  lvr: number | null;
}

export interface ApplicantProfile {
  loan: LoanProfile;
  applicant: {
    /** First, middle (when given) and last name. */
    name: string;
    firstName: string;
    /** Only when the applicant entered one. */
    middleName?: string;
    lastName: string;
    email: string;
    age: number | null;
    residency?: string;
    visaMonthsRemaining: number | null;
    relationship?: string;
    isCouple: boolean;
    jointApplicant: boolean;
    joint: { name: string; status: string; progress: number } | null;
    dependants: number;
    livingStatus?: string;
    livingLabel?: string;
    monthsAtAddress: number | null;
    addressHistoryMonths: number;
  };
  employment: {
    types: string[];
    primaryType: string | null;
    employer: string | null;
    role: string | null;
    currentTenureMonths: number | null;
    historyMonths: number;
  };
  address: string;
  income: {
    entries: { type: string; label: string; amount: number; frequency: string; annual: number }[];
    declaredAnnual: number;
  };
  liabilities: Liability[];
  expenses: {
    declaredMonthly: number;
    householdMonthly: number;
    sharePct: number;
    shareBasis: string;
    partner: { name: string; annual: number } | null;
    rentMonthly: number;
    isRenter: boolean;
  };
  documents: {
    payslips: AssessedPayslip[];
    payslipsPending: AssessedPayslip[];
    uploaded: Record<string, boolean>;
  };
  bank: { connected: boolean; conduct: string | null };
  bureau: { score: number | null; source: string };
}

/** Inputs ledger (console): every field, its value and where it came from. */
export interface LedgerRow {
  label?: string;
  value: string | number;
  source: string;
  screen: string | null;
  note?: string;
}
export interface LedgerGroup {
  id: string;
  title: string;
  rows: LedgerRow[];
}

/* ── income verification ────────────────────────────────────────────────── */

export interface IncomeCheck {
  id: string;
  label: string;
  status: IncomeCheckStatus;
  detail: string;
}

export interface IncomeVerification {
  status: IncomeStatus;
  declaredWage: number;
  declaredAnnual: number;
  assessedAnnual: number;
  byType: Record<string, number>;
  checks: IncomeCheck[];
  basisNote: string;
  payslipAnnual: number | null;
  ytdAnnual: number | null;
  verifiedAnnual: number | null;
  variancePct: number | null;
  count: number;
  latest: AssessedPayslip | null;
  daysSinceLatest: number | null;
  baseAnnual?: number;
  variableAnnual?: number;
  payslipBasis?: string;
}

/* ── serviceability ─────────────────────────────────────────────────────── */

export interface Commitment extends Liability {
  basis: string;
  excluded: boolean;
}

/** Consumer (household) serviceability. `business` / `mode` are absent. */
export interface ConsumerServiceability {
  business?: undefined;
  mode?: undefined;
  term: number;
  termAssumed: boolean;
  incomeLines: { type: string; label: string; raw: number; pct: number; counted: number; taxable: boolean }[];
  grossAnnual: number;
  grossMonthly: number;
  taxableAnnual: number;
  taxAnnual: number;
  taxMonthly: number;
  netMonthly: number;
  hem: number;
  declaredLiving: number;
  livingUsed: number;
  livingBasis: string;
  rent: number;
  commitments: Commitment[];
  commitmentsMonthly: number;
  customerRate?: number | null;
  assessmentRate: number | null;
  bufferPct: number;
  newRepayActual: number;
  newRepayAssessed: number;
  totalOutgoings: number;
  surplus: number;
  nsr: number | null;
  dsr: number | null;
  dti: number | null;
  totalDebt: number;
  maxLoan: number | null;
  thresholds: { minSurplus: number; minNsr: number; maxDsr: number; maxDti: number };
}

export interface DocPath {
  id: DocPathId;
  label: string;
  evidence: string[];
  why: string;
  upgrade: string | null;
  reasons?: { low: string[]; lite: string[] };
}

/** Commercial serviceability (house DSCR / doc path). */
export interface BusinessServiceability {
  business: true;
  mode: BusinessServiceabilityMode;
  lowDoc: { eligible: boolean; reasons: string[]; path: DocPath };
  docPath: DocPath;
  grossAnnual: number;
  grossMonthly: number;
  netMonthly: number;
  ebitda: number;
  turnover: number;
  commitmentsMonthly: number;
  newRepayActual: number;
  newRepayAssess: number;
  totalOutgoings: number;
  assessmentRate: number;
  bufferPct: number;
  surplus: number;
  dscr: number | null;
  nsr: number | null;
  dsr: number | null;
  leverage: number | null;
  totalDebt: number;
  maxLoan: number;
  thresholds: { minSurplus: number; minNsr: number; minDscr: number; maxDsr: number };
  hem: number;
}

/** Either shape; narrow with `svc.business` (true only for the commercial shape). */
export type Serviceability = ConsumerServiceability | BusinessServiceability;

export interface PartySummary {
  homeowner?: boolean;
  residency?: string;
  age?: number | null;
  consents?: number;
}

export interface BusinessDirectorStatus {
  id?: string;
  name?: string;
  role?: string;
  shareholding: number;
  guarantor: boolean;
  isApplicant: boolean;
  status: string;
  progress: number;
  summary: PartySummary | null;
}

export interface BusinessProfile {
  structure?: string;
  entityName: string;
  tradingName: string;
  abn: string;
  acn: string;
  abnStatus: string;
  abnMonths: number | null;
  gstRegistered: boolean;
  gstMonths: number;
  lookedUp: boolean;
  lookupSource: string;
  industry: string;
  industryCode: string;
  employees: string;
  turnoverBand: string;
  premises: string;
  address: string;
  state: string;
  postcode: string;
  purpose?: string;
  purposeLabel?: string;
  financials: {
    provided: boolean;
    turnover: number;
    netProfit: number;
    depreciation: number;
    interestPaid: number;
    addbacks: number;
    ebitda: number;
    yearsTrading: number | null;
    financialYearEnd?: string;
    basLodged?: boolean | 'na' | null;
    atoDebt: number;
    atoPlan?: boolean | null;
    margin: number | null;
  };
  assets: { id?: string; type?: string; description?: string; value: number; label?: string }[];
  liabilities: { id?: string; type?: string; lender?: string; balance: number; monthly: number; limit: number; label?: string; refinance: boolean }[];
  assetsTotal: number;
  liabTotal: number;
  existingMonthly: number;
  refinanceBalance: number;
  netPosition: number;
  directors: BusinessDirectorStatus[];
  guarantors: number;
  profilesRequired: number;
  profilesComplete: number;
  homeowner: boolean;
  bureauScore: number | null;
}

/* ── policy rules & lender results ──────────────────────────────────────── */

export interface RuleSource {
  id?: string;
  label: string;
  result: string;
  kind: string;
  source: string;
}
export interface PolicyRule {
  category: string;
  id: string;
  label: string;
  policy: string;
  actual: string;
  result: RuleResult;
  reason: string | null;
  house?: boolean;
  sources: RuleSource[];
}

/** One predicted offer inside a lender's published band. */
export interface Offer {
  rate: number;
  rateLabel: string;
  band: [number, number];
  predictedRate: number;
  flex: number;
  flexAsked: number;
  flexLimited: 'grade' | 'floor' | null;
  brokerage: number;
  brokerageAsked: number;
  brokerageCap: number | null;
  bandLabel: string;
  comp: number;
  compLabel: string;
  compBasis: string;
  term: number;
  monthly: number;
  fortnightly: number;
  weekly: number;
  principal: number;
  upfront: number;
  estFee: number | null;
  monthlyFee: number | null;
  etFee: string;
  totalCost: number;
  balloon: number;
  totalInterestFees: number;
  stressMonthly: number;
  confidence: ConfidenceBand;
  expectedError: number;
}

export interface RateContribution {
  id: string;
  label: string;
  pct: number;
  points?: number;
}

export interface RatePrediction {
  rate: number;
  band: [number, number];
  width: number;
  position: number;
  scoreBanded: boolean;
  key: string;
  contributions: RateContribution[];
  calibration: { n: number; offset: number; mae: number | null; bias: number | null; applied: boolean; review?: boolean };
  expectedError: number;
  confidence: ConfidenceBand;
  proxy: boolean;
  flags: string[];
  explain: string;
}

/** Lender Metrix product result (cited checks, band, costs). */
export interface LmProductResult {
  lender: string;
  product: string;
  scope: string;
  approvalProbability: number | null;
  unresolved: number;
  failures: number;
  ranking?: { components: Record<string, number>; score: number | null; [key: string]: unknown };
  [key: string]: unknown;
}

export interface LenderInfo {
  id: string;
  name: string;
  displayName: string;
  abbr: string;
  product: string;
  logo: string | null;
  logoBg: string;
  types: string[];
  sla: string;
  extraRepayments: string;
}

export interface RankBreakdown {
  fit: number;
  cost: number;
  rate: number;
  fees: number;
  documents: number;
  likelihood?: number;
}

/** One screened lender product. */
export interface LenderResult {
  lender: LenderInfo;
  rules: PolicyRule[];
  decision: Decision;
  offer: Offer | null;
  prediction: RatePrediction | null;
  svc: Serviceability;
  metrix: LmProductResult;
  approval: number;
  score: number | null;
  counts: { pass: number; refer: number; fail: number; pending: number };
  failReasons: string[];
  referReasons: string[];
  conditions: string[];
  confirmations: number;
  likelihood?: ApprovalEstimate;
  rank?: RankBreakdown;
}

/** A lender result that carries a priced offer (and so a prediction). */
export type PricedResult = LenderResult & { offer: Offer; prediction: RatePrediction };

/* ── pricing ────────────────────────────────────────────────────────────── */

export interface ScoreFactor {
  id: string;
  label: string;
  max: number;
  points: number;
  input: string;
  missing: boolean;
}
export interface PricingScore {
  version: string;
  business?: boolean;
  factors: ScoreFactor[];
  total: number;
  grade: Grade;
  completeness: number;
  lenderGrades: { liberty: string; pepper: string };
}

/* ── recommendation, cards, live ────────────────────────────────────────── */

export interface Assumption {
  field: string;
  value: string | number;
  why: string;
}

export interface WhatIfScenario {
  id: string;
  label: string;
  detail: string;
  eligible: PricedResult[];
  count: number;
  lenders: string[];
}

export interface Recommendation {
  status: RecommendationStatus;
  headline: string;
  why: string[];
  conditions: string[];
  suggestion?: string;
  quoteRequired?: string[];
  lenderId?: string;
  savingVsNext?: number | null;
  nextBest?: string | null;
  scenarios?: WhatIfScenario[];
}

/** A shortlisted lender in the shape <LenderCard> / <LenderOffer> render. */
export interface LenderCard {
  id: string;
  name: string;
  displayName: string;
  abbr: string;
  logo: string | null;
  logoBg: string;
  rate: string;
  comp: string;
  best: boolean;
  rateConfidence: string;
  etFee: string;
  estFee: string;
  brokFee: string;
  brokerageNote: string;
  rateFlex: number;
  predictedRate: number;
  baseRepay: string;
  monthlyFee: string;
  totalRepay: string;
  totalRepayNum: number;
  types: string[];
  approval: number;
  approvalMode: string;
  likelihood?: ApprovalEstimate;
  reasons: string[];
  sla: string;
  loanTerm: string;
  extraRepayments: string;
  capacityNote: string;
  conductNote: string;
  stabilityNote: string;
  anikaMessage: string;
  decision: Decision;
  weekly: number;
  totalCost: number;
  principal: number;
  term: number;
  balloon: number;
  estFeeNum: number | null;
  monthlyFeeNum: number | null;
  brokerageNum: number;
  rateNum: number;
  compNum: number;
  product: string;
}

/** A potential lender in Anika Live. */
export interface LiveLender {
  id: string;
  name: string;
  displayName: string;
  product: string;
  abbr: string;
  logo: string | null;
  logoBg: string;
  rate: number;
  band: string;
  monthly: number;
  term: number;
  confidence: ConfidenceBand;
  likelihood?: ApprovalEstimate;
  fit: number;
  decision: Decision;
  comp: number;
  compBasis: string;
  brokerage: number;
  estFee: number | null;
  monthlyFee: number | null;
  principal: number;
  balloon: number;
  totalCost: number;
}

export interface LiveSummary {
  lenders: LiveLender[];
  quoteOnly: string[];
  outside: number;
  completeness: number;
  estimateVersion: string;
}

export interface AssessmentHeadline {
  grossMonthly: number;
  netMonthly: number;
  surplus: number;
  dsr: number | null;
  debtRepayments: number;
  matches: number;
  panel: number;
  status: 'green' | 'amber' | 'red' | 'grey' | string;
}

export interface LogEntry {
  stage: string;
  msg: string;
  level: LogLevel;
  ms?: number;
}

/** The full staff assessment (app/engine/assess.py run_assessment). */
export interface Assessment {
  ranAt: string;
  policyVersion: string;
  profile: ApplicantProfile;
  ledger: LedgerGroup[];
  income: IncomeVerification;
  business: { profile: BusinessProfile; svc: BusinessServiceability } | null;
  noPolicy: boolean;
  scenario: Record<string, unknown> & { product: string | null };
  assumptions: Assumption[];
  pricing: PricingScore;
  controls: { brokerage: number; rateFlex: number };
  results: LenderResult[];
  eligible: PricedResult[];
  quoteRequired: LenderResult[];
  declined: LenderResult[];
  best: PricedResult | null;
  recommendation: Recommendation;
  cards: LenderCard[];
  live: LiveSummary;
  headline: AssessmentHeadline;
  log: LogEntry[];
}
