/**
 * Types for the AutoPass gateway as seen by a customer through the Lumio BFF
 * (/api/vehicle-marketplace/*). They mirror gateway/main.py responses; money is integer cents.
 */

export type ApVehicleStatus = "Draft" | "Live" | "Reserved" | "Sold";

export interface ApDocument {
  id: string;
  name: string; // "<category>:<filename>", e.g. "ppsr:certificate.pdf"
  mime?: string;
  state: "clean" | "quarantined";
}

export interface ApVehicle {
  id: string;
  dealer_org: string;
  dealership: string;
  vin: string;
  rego: string;
  make: string;
  model: string;
  variant: string;
  year: number;
  condition: "New" | "Used" | "Demonstrator";
  odometer: number;
  price_cents: number;
  location: string;
  body: string;
  fuel: string;
  engine: string;
  efficiency: string;
  extras: string[];
  photos: string[];
  status: ApVehicleStatus;
  documents: ApDocument[];
}

export type OfferKind = "vehicle" | "trade_in" | "delivery" | "aftermarket";

export interface ApOffer {
  id: string;
  deal_id: string;
  kind: OfferKind;
  amount: number; // cents
  terms: string;
  expires: number; // unix seconds
  created?: number;
  accepted: number | null;
  accepted_by?: string | null;
  accepted_by_name?: string | null;
  declined?: number | null;
  declined_by?: string | null;
  decline_reason?: string | null;
}

export interface ApMessage {
  id: string;
  deal_id: string;
  author: string;
  author_name: string;
  /** Who wrote it, relative to this deal. */
  author_role?: "customer" | "dealer" | "broker" | "participant";
  body: string;
  attachment: string | null;
  meeting: string | null;
  created: number;
  /** "event" = system timeline entry written by the gateway; "message" = written by a person. */
  kind?: "message" | "event";
}

export interface ApDeposit {
  id: string;
  amount_cents: number;
  method: "card" | "becs_debit";
  state: "requires_payment" | "processing" | "succeeded" | "failed" | "cancelled" | "refunded";
  provider: string;
  created: number;
  updated: number;
}

export type DealStatus =
  | "Requested"
  | "Offer accepted"
  | "Test drive requested"
  | "Test drive completed"
  | "Contract pending"
  | "Settlement pending"
  | "Ready for handover"
  | "Completed"
  | "Cancelled";

export interface FactorySpec {
  make: string;
  model: string;
  variant?: string;
  colour?: string;
  options?: string[];
  max_price_cents?: number | null;
}

export interface ApDeal {
  id: string;
  customer_id: string;
  dealer_org: string;
  dealer_name: string;
  broker_org: string | null;
  broker_name: string | null;
  broker_authority: "negotiate" | "purchase" | null;
  vehicle_id: string | null;
  vehicle: { title: string; photo: string | null; price_cents: number; odometer: number; fuel: string; status: ApVehicleStatus; location: string } | null;
  brief: string;
  trade_in: string;
  status: DealStatus;
  created: number;
  order_type: "enquiry" | "factory" | "sourcing" | "stock";
  spec: FactorySpec | null;
  offers: ApOffer[];
  messages: ApMessage[];
  documents: ApDocument[];
  deposits: ApDeposit[];
  summary: { currency: "AUD"; vehicle_cents: number | null; trade_in_cents: number; delivery_cents: number; aftermarket_cents: number; net_cents: number };
  viewer: "customer" | "broker" | "dealer" | "participant";
  finance: Record<string, unknown> | null;
  can: { accept: boolean; decline: boolean; purchase: boolean; deposit: boolean; offer: boolean; stage: boolean; variation: boolean };
}

export interface ApGrant {
  broker_org: string;
  broker_name: string;
  authority: "negotiate" | "purchase";
  max_cents: number | null;
  aion_consent: boolean;
  active: boolean;
  granted: number;
}

export interface ApInsight {
  engine: string;
  anika_ai: {
    comparable_count: number;
    asking_price_rank: number | null;
    comparison_scope: string;
    documents: { id: string; name: string; state: string }[];
    document_assessment: string;
    next_action: string;
  };
}

export interface DepositStart {
  id: string;
  state: ApDeposit["state"];
  amount_cents: number;
  method: ApDeposit["method"];
  provider: string; // "stripe" | "sandbox"
  client_secret: string;
  publishable_key: string;
}

export interface FinanceScenarioResult {
  financed_cents: number;
  monthly_payment_cents: number;
  balloon_cents: number;
  warning: string;
}

/** Everything the customer dashboard may ask AutoPass to do. Live and preview implement the same contract. */
export interface AutopassApi {
  readonly mode: "live" | "preview";
  marketplace(): Promise<{ vehicles: ApVehicle[] }>;
  organisations(): Promise<{ organisations: { id: string; name: string; kind: "dealer" | "broker" }[] }>;
  deals(): Promise<{ deals: ApDeal[] }>;
  deal(id: string): Promise<ApDeal>;
  request(body: { dealer_org: string; brief: string; vehicle_id?: string | null; trade_in?: string; order_type?: "enquiry" | "factory" | "sourcing"; spec?: FactorySpec | null }): Promise<{ id: string }>;
  accept(dealId: string, offerId: string): Promise<{ ok: true }>;
  decline(dealId: string, offerId: string, reason: string): Promise<{ ok: true }>;
  message(dealId: string, body: string): Promise<{ id: string }>;
  uploadDocument(dealId: string, file: File): Promise<{ id: string; state: string }>;
  testDrive(dealId: string, note: string): Promise<{ ok: true }>;
  cancel(dealId: string, note: string): Promise<{ ok: true }>;
  purchase(dealId: string, note?: string): Promise<{ ok: true; status: string }>;
  linkBroker(dealId: string, brokerOrg: string): Promise<{ ok: true }>;
  brokerAuthority(): Promise<{ grants: ApGrant[]; brokers: { id: string; name: string }[] }>;
  grantBroker(brokerOrg: string, body: { authority: "negotiate" | "purchase"; max_price_cents?: number | null; aion_consent?: boolean }): Promise<{ ok: true }>;
  financeScenario(dealId: string, scenario: Record<string, unknown>): Promise<FinanceScenarioResult>;
  insight(vehicleId: string): Promise<ApInsight>;
  startDeposit(dealId: string, amount_cents: number, method: "card" | "becs_debit"): Promise<DepositStart>;
  /** Sandbox only. In live mode the provider's hosted fields confirm and a signed webhook updates AutoPass. */
  sandboxConfirm(dealId: string, depositId: string, outcome: "processing" | "succeeded" | "failed"): Promise<{ ok: true }>;
  /** Preview only: lets the UI refresh when simulated dealers and brokers reply. */
  subscribe?(cb: () => void): () => void;
}
