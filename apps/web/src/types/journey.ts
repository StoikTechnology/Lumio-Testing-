/**
 * JOURNEY STATE — everything the customer enters, held in AppContext.
 *
 * This is also the input to the engines and, via integrations/wire.ts, the body the
 * Lumio API receives (services/api treats it as untrusted input and re-derives
 * everything that matters). Form inputs keep strings as typed ('25000', '4'), so
 * many numeric fields are `NumLike`; the engines parse them with `num()`.
 */

/** A value typed into an input: number, numeric string, or blank. */
export type NumLike = number | string | null | undefined;
/** A calendar date: Date in the browser, 'YYYY-MM-DD' on the wire. */
export type DateLike = Date | string | null | undefined;

export type LoanUse = 'personal' | 'business';
export type Flow = 'consumer' | 'business' | 'director';
export type ProductId = 'personal' | 'car' | 'caravan' | 'motorbike' | 'motorhome' | 'bizvehicle' | 'equipment' | 'bizunsecured';
export type Frequency = 'weekly' | 'fortnightly' | 'monthly' | 'annually' | 'quarterly';
export type InviteStatus = 'not_sent' | 'invited' | 'opened' | 'in_progress' | 'completed';

/** Status of a director's / joint applicant's private profile (never their answers). */
export interface InviteState {
  status: InviteStatus | string;
  progress?: number;
  updatedAt?: string;
  sentAt?: string;
  openedAt?: string;
  completedAt?: string;
  summary?: PartySummary | null;
}

export interface PartySummary {
  homeowner: boolean;
  residency?: string;
  age?: number | null;
  consents?: number;
}

export interface Vehicle {
  id?: string;
  year?: number | string;
  make?: string;
  model?: string;
  badge?: string;
  series?: string;
  body?: string;
  transmission?: string;
  fuel?: string;
  engine?: string;
  drive?: string;
  vin?: string;
  rego?: string;
  regoState?: string;
  odometer?: NumLike;
  source?: string;
  /** How the vehicle was identified on RegoLookup ('rego' / 'vin'), or provider lookup metadata. */
  lookup?: 'rego' | 'vin' | Record<string, unknown> | null;
  ppsr?: PpsrCheck | null;
  plate?: string;
  regoStatus?: string;
  regoExpiry?: string;
  colour?: string;
  [extra: string]: unknown;
}

/** PPSR search result kept on a vehicle (services/vehicleData.ts checkPpsr). */
export interface PpsrCheck {
  ok?: boolean;
  encumbered?: boolean;
  writtenOff?: boolean;
  stolen?: boolean;
  searchNumber?: string;
  [extra: string]: unknown;
}

/** Structured address from the address lookup (services/addressLookup resolveAddress). */
export interface AddressParts {
  unit?: string;
  street?: string;
  suburb?: string;
  state?: string;
  postcode?: string;
  placeId?: string;
  lat?: number;
  lng?: number;
  formatted?: string | null;
}

export interface Address {
  address: string;
  years: string;
  months: string;
  status: string;
  /** Structured parts from Google Places (street, suburb, state, postcode …). */
  parts?: AddressParts | null;
}

export interface Employment {
  employer?: string;
  role?: string;
  phone?: string;
  years: string;
  months: string;
  [extra: string]: unknown;
}

export interface IncomeEntry {
  amount: NumLike;
  frequency: Frequency | string;
}

/** One row of a repeatable asset / liability card (`items[itemId]`). Fields vary by type. */
export type ItemFields = Record<string, unknown> & { consolidate?: boolean };
export interface ItemGroup {
  nextId: number;
  items: Record<string, ItemFields>;
}

export interface RealEstateLink {
  id?: string | number;
  propertyType?: string;
  lender?: string;
  currentBalance?: NumLike;
  monthlyRepayment?: NumLike;
  interestRate?: NumLike;
  consolidate?: boolean;
  [extra: string]: unknown;
}

export interface RentDeclaration {
  sole?: 'yes' | 'no' | boolean | null;
  amount?: NumLike;
  frequency?: string;
  leaseCount?: NumLike;
  fullAmount?: NumLike;
}

export interface JointApplicantState {
  name: string;
  email: string;
  mobile: string;
  sameAddress: boolean;
  /** Invite token (local preview) or 'sent' once the API has emailed the link. */
  token: string | null;
  inviteLink?: string | null;
  invite: InviteState | null;
}

export interface PartnerState {
  firstName: string;
  lastName: string;
  mobile: string;
  email: string;
  income: NumLike;
  frequency: string;
}

/** Fields extracted from a payslip (browser parser or the Anika LLM service). */
export interface PayslipFields {
  employer?: string;
  abn?: string;
  employeeName?: string;
  employmentBasis?: string;
  frequency?: string;
  periodStart?: DateLike;
  periodEnd?: DateLike;
  payDate?: DateLike;
  grossThisPeriod?: number;
  netThisPeriod?: number;
  taxThisPeriod?: number;
  superThisPeriod?: number;
  ytdGross?: number;
  baseThisPeriod?: number;
  variableThisPeriod?: number;
  hourlyRate?: number;
}

export interface Payslip {
  id: string;
  documentId?: string;
  fileName: string;
  size?: number;
  uploadedAt?: string;
  /** extracted · needs_review · pending (API queued the extraction for retry) · error */
  status: 'extracted' | 'needs_review' | 'pending' | 'error' | string;
  fields: PayslipFields;
  fieldConfidence?: Record<string, number>;
  confidence: number;
  missing: string[];
  warnings: string[];
  earnings?: { line: string; kind: 'base' | 'variable'; amount: number }[];
  method?: string;
}

export interface BusinessDetails {
  structure: string;
  abn: string;
  acn: string;
  entityName: string;
  tradingName: string;
  businessNames?: string[];
  /** Trust name (trust structures, from the ABN record). */
  trustName?: string;
  abnStatus: string;
  abnRegisteredFrom: string;
  gstRegistered: boolean | null;
  gstRegisteredFrom: string;
  entityType: string;
  lookupSource: string;
  address: string;
  state: string;
  postcode: string;
  industry: string;
  industryCode: string;
  description?: string;
  employees: string;
  turnoverBand: string;
  premises: string;
  [extra: string]: unknown;
}

export interface Director {
  id: string;
  name: string;
  role: string;
  shareholding: NumLike;
  appointed?: string;
  email: string;
  mobile: string;
  guarantor: boolean;
  isApplicant: boolean;
  /** Absent until an invite is sent (people pre-filled from the ABN record have none). */
  token?: string | null;
  inviteLink?: string | null;
  invite?: InviteState | null;
  /** Where an officeholder came from (ASIC lookup source label). */
  lookup?: string;
}

export interface BusinessFinancials {
  turnover: NumLike;
  netProfit: NumLike;
  depreciation?: NumLike;
  interestPaid?: NumLike;
  addbacks?: NumLike;
  financialYearEnd?: string;
  yearsTrading: NumLike;
  /** 'na' = not GST registered (no BAS to lodge). */
  basLodged?: boolean | 'na' | null;
  atoDebt?: NumLike;
  atoPlan?: boolean | null;
}

export interface BusinessAsset {
  id: string;
  type: string;
  description?: string;
  value: NumLike;
}

export interface BusinessLiability {
  id: string;
  type: string;
  lender?: string;
  balance: NumLike;
  limit?: NumLike;
  monthly?: NumLike;
  refinance?: boolean;
}

export interface JourneyState {
  // ── navigation
  currentScreen: number;
  completedScreens: number[];
  loanUse: LoanUse;
  /** Set only inside a director / joint applicant's private portal. */
  flowOverride: 'director' | null;
  flowComplete: boolean;
  blocked: { screen: number; at: number } | null;

  // ── product & loan
  loanType: ProductId;
  /** Ids of the eligibility items ticked ('age', 'b-abn' …). */
  checkedEligibility: string[];
  selectedLender: string | null;
  vehicleCondition: 'new' | 'used' | 'demo' | string;
  /** '' until the customer chooses (DS-7). */
  purchaseType: 'dealer' | 'private' | string;
  /** null until the customer answers "Have you found it?" (DS-7). */
  vehicleFound: boolean | null;
  vehicle: Vehicle | null;
  tradeIn: boolean;
  tradeInVehicle: Vehicle | null;
  /** Trade-in still under finance? (Yes / No chips on Loan details). */
  tradeInFinance?: boolean | NumLike;
  securityVehicle: Vehicle | null;
  securityType: 'secured' | 'unsecured';
  securityAssetType: string;
  loanAmount: NumLike;
  loanTerm: NumLike;
  deposit: NumLike;
  balloonPct: NumLike;
  purpose: string;
  businessPurpose: string;
  equipmentClass: string;
  gstOnPurchase: boolean;

  // ── applicant
  firstName: string;
  /** As on their ID and credit file; '' with `noMiddleName` when they don't have one. */
  middleName: string;
  /** "I don't have a middle name" (Your profile asks for a middle name or this tick). */
  noMiddleName: boolean;
  lastName: string;
  /** Optional ('' = prefer not to say). Not used by the engines. */
  gender: string;
  mobile: string;
  email: string;
  dob: DateLike;
  residency: string;
  visaExpiry: DateLike;
  relationshipStatus: string;
  dependants: NumLike;
  dependantAges: NumLike[];
  livingStatus: string;
  addresses: Address[];
  addressHistoryUnder3: boolean;
  employmentTypes: string[];
  empHistory: Record<string, Employment[]>;
  employmentHistoryUnder3: boolean;
  jointApplicant: boolean;
  joint: JointApplicantState;
  partnerSupport: boolean | null;
  partner: PartnerState;

  // ── financials
  incomeTypes: string[];
  incomeEntries: Record<string, IncomeEntry>;
  assets: Record<string, boolean>;
  assetsData: Record<string, ItemGroup>;
  liabilities: Record<string, boolean>;
  liabilitiesData: Record<string, ItemGroup>;
  realEstateLinks: Record<string, RealEstateLink>;
  expenses: Record<string, number>;
  /** The customer has checked and confirmed their living expenses (Anika's figures are only a suggestion). */
  expensesConfirmed?: boolean;
  /** "I don't have any assets" / "I don't have any debts" (PF-9). */
  noAssets?: boolean;
  noLiabilities?: boolean;
  sharedExpenses: boolean;
  sharedPct: number;
  rent: RentDeclaration;

  // ── consent, documents, verification
  checkedConsents: number[];
  uploadedDocs: Record<string, boolean>;
  payslips: Payslip[];
  bankConnected: boolean;
  /** Staff console only: the bank setting is a what-if (send it, even "not connected"); false = use the application's data. */
  bankWhatIf?: boolean;
  bankConduct: string;
  /** One-line summary of connected banks ('ANZ · Secure Connect  ·  NAB · Statement Upload'). */
  bankConnectionSummary?: string | null;
  selectedBank: string | null;
  bureauScore: number | null;
  selectedServiceability: string;

  // ── business (commercial) journey
  business: BusinessDetails;
  directors: Director[];
  businessFinancials: BusinessFinancials;
  businessAssets: BusinessAsset[];
  businessLiabilities: BusinessLiability[];

  // ── director / joint portal only
  directorEntity?: string | null;
  portalKind?: 'director' | 'joint';

  // ── help
  /** "Ask us to review my application" (no lender matched): recorded for a Lumio Finance broker. */
  reviewRequested?: ReviewRequest | null;

  // ── staff console (stripped from the wire — integrations/wire.ts)
  consoleOpen: boolean;
}

/** The customer asked a broker to review their application (AnikaNoMatch). */
export interface ReviewRequest {
  /** ISO timestamp. */
  at: string;
  /** Screen id they asked from. */
  screen: string;
  reason: 'no_match';
}

/** Partial updates accepted by updateState(). */
export type JourneyPatch = Partial<JourneyState>;
