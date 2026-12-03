/**
 * PREVIEW ONLY. An in-browser stand-in for the AutoPass gateway, used when the dashboard runs without
 * the BFF (static preview builds). It implements the same AutopassApi contract and the same rules as
 * gateway/main.py (stage transitions, single accepted/declined offer per component, deposit limits,
 * reservation on acceptance), and simulates dealership and broker replies so every flow can be tried.
 *
 * Nothing here is used when NEXT_PUBLIC_AUTOPASS_MODE=live. Dealers and brokers then answer from
 * their own AutoPass workspaces, and payments are confirmed by the provider's signed webhook.
 */
import { VEHICLES } from "@/features/marketplace/data/vehicles";
import { LUMIO_BROKER } from "./brokerProfile";
import { vehicleImages, type VehicleImageKey } from "@/features/marketplace/data/imageMap";
import type {
  ApDeal, ApDeposit, ApDocument, ApGrant, ApInsight, ApMessage, ApOffer, ApVehicle, AutopassApi,
  DealStatus, DepositStart, FactorySpec, OfferKind,
} from "./types";
import { memberStorage } from "@/shared/member/memberData";

const KEY = "lumio:autopass-preview:v1";
const EVENT = "lumio:autopass-preview";
const CUSTOMER = { id: "lumio:mbr_00847", name: "Moses Okafor", first: "Moses", state: "QLD", city: "Brisbane" };
const PREVIEW_BROKER = LUMIO_BROKER;

/** Fictional salespeople for the preview. Live data comes from the dealer's AutoPass users. */
const SALES: Record<string, string> = {
  "Toyota Direct": "Jason Wu", "Ford City Motors": "Priya Nair", "Mazda Sydney": "Ben Carter", "Tesla Sydney": "Olivia Grant",
  "Mercedes-Benz": "Daniel Hoffmann", "Kia Sydney": "Grace Kim", "BMW Sydney": "Tom Becker", "Hyundai Direct": "Emily Tran",
  "Isuzu Ute": "Liam Walsh", "Audi Centre": "Sophie Martin", "Mitsubishi Sydney": "Kenji Sato", Volkswagen: "Lucas Meyer",
  "Tesla Brisbane": "Ava Thompson",
};

/** Photo per make/model, so each listing shows its own car rather than a body-type placeholder. */
function photoKey(make: string, model: string, fallback: string): VehicleImageKey {
  const m = `${make} ${model}`.toLowerCase();
  const table: [string, VehicleImageKey][] = [
    ["hilux", "toyota_hilux"], ["ranger", "ford_ranger"], ["cx-60", "mazda_cx60"], ["model y", "tesla_modely"], ["model 3", "tesla_model3"],
    ["cybertruck", "tesla_cybertruck"], ["glc", "benz_glc"], ["ev6", "kia_ev6"], ["x5", "bmw_x5"], ["tucson", "hyundai_tucson"],
    ["d-max", "isuzu_dmax"], ["q5", "audi_q5"], ["outlander", "mitsubishi_outlander"], ["amarok", "volkswagen_amarok"],
  ];
  return (table.find(([k]) => m.includes(k))?.[1] ?? (fallback as VehicleImageKey)) || "ev";
}

const slug = (s: string) => "dealer-" + s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const now = () => Math.floor(Date.now() / 1000);
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
const money = (c: number) => (c / 100).toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const VIN_CHARS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
const vinFor = (n: number, make: string) => {
  let out = (make.replace(/[^A-Z]/gi, "").toUpperCase() + "XXX").slice(0, 3).replace(/[IOQ]/g, "X");
  let x = n * 7919 + 104729;
  while (out.length < 17) { out += VIN_CHARS[x % VIN_CHARS.length]; x = Math.floor(x / 3) + n * 31 + out.length * 17; }
  return out;
};

function seedVehicles(): ApVehicle[] {
  return VEHICLES.map((v) => {
    const condition = v.badge === "new" ? "New" : v.badge === "demo" ? "Demonstrator" : "Used";
    const docs: ApDocument[] = condition === "New"
      ? [{ id: `doc-${v.id}-w`, name: "warranty:manufacturer-warranty.pdf", state: "clean" }]
      : [
          { id: `doc-${v.id}-l`, name: "logbook:service-logbook.pdf", state: "clean" },
          { id: `doc-${v.id}-p`, name: "ppsr:ppsr-search-certificate.pdf", state: "clean" },
          { id: `doc-${v.id}-d`, name: "damage:damage-history-report.pdf", state: "clean" },
        ];
    if (condition !== "New") docs.push({ id: `doc-${v.id}-i`, name: "inspection:pre-sale-inspection.pdf", state: "clean" });
    return {
      id: `ap-veh-${v.id}`, dealer_org: slug(v.dealer), dealership: v.dealer.includes(v.suburb) ? v.dealer : `${v.dealer} ${v.suburb}`, vin: vinFor(v.id, v.make),
      rego: condition === "New" ? "" : `${v.state}${(v.id * 4271).toString(36).toUpperCase().slice(0, 4)}`, make: v.make, model: v.model,
      variant: v.variant, year: v.year, condition, odometer: v.odometer || v.km, price_cents: v.price * 100, location: `${v.suburb} ${v.state}`,
      body: v.body, fuel: v.fuel, engine: v.engine, efficiency: "", extras: v.features, photos: [vehicleImages[photoKey(v.make, v.model, v.img)]],
      status: "Live", documents: docs,
    };
  });
}

interface DealRec {
  id: string; dealer_org: string; broker_org: string | null; vehicle_id: string | null; brief: string; trade_in: string;
  status: DealStatus; created: number; order_type: ApDeal["order_type"]; spec: FactorySpec | null;
}
type Job = { due: number; kind: string; deal: string; data?: Record<string, unknown> };
interface State {
  v: 1; vehicles: ApVehicle[]; deals: DealRec[]; offers: ApOffer[]; messages: ApMessage[];
  documents: (ApDocument & { deal_id: string })[]; deposits: (ApDeposit & { deal_id: string })[];
  grants: ApGrant[]; jobs: Job[];
}

function dealerName(org: string, vehicles: ApVehicle[]) {
  const v = vehicles.find((x) => x.dealer_org === org);
  return v ? v.dealership : org;
}
function salesperson(org: string, vehicles: ApVehicle[]) {
  const d = VEHICLES.find((x) => slug(x.dealer) === org);
  return { id: `sales:${org}`, name: d ? `${SALES[d.dealer] ?? "Sales team"}` : "Sales team", dealer: d?.dealer ?? dealerName(org, vehicles) };
}

/** Starting point: the Tucson from Moses's Lumio application, already enquired about with his HiLux as trade-in. */
function seed(): State {
  const vehicles = seedVehicles();
  const t = now();
  const tucson = vehicles.find((v) => v.model === "Tucson")!;
  const sp = salesperson(tucson.dealer_org, vehicles);
  const dealId = "deal-tucson-1108";
  const trade = "2024 Toyota Hilux SR5 Double Cab · 12,400 km · Glacier White · good condition · finance owing with Pepper Money (payout about $43,090) · expecting around $50,000";
  const msg = (author: string, author_name: string, body: string, created: number, kind: "message" | "event" = "message"): ApMessage =>
    ({ id: uid("msg"), deal_id: dealId, author, author_name, body, attachment: null, meeting: null, created, kind });
  return {
    v: 1, vehicles, grants: [], jobs: [], documents: [], deposits: [],
    deals: [{ id: dealId, dealer_org: tucson.dealer_org, broker_org: null, vehicle_id: tucson.id, status: "Requested", created: t - 3 * 86400, order_type: "enquiry", spec: null,
      brief: "Hi, is the Tucson Highlander still available? We're in Brisbane and would need it delivered. Finance is being arranged through Lumio.", trade_in: trade }],
    offers: [
      { id: "off-veh-1", deal_id: dealId, kind: "vehicle", amount: tucson.price_cents, terms: "Drive-away price including registration, stamp duty and dealer delivery. Vehicle held for 72 hours once accepted.", expires: t + 2 * 86400, created: t - 2 * 86400, accepted: null },
      { id: "off-del-1", deal_id: dealId, kind: "delivery", amount: 129000, terms: "Covered transport Liverpool NSW to your Brisbane address, 5 to 8 business days, transit insurance included.", expires: t + 2 * 86400, created: t - 2 * 86400, accepted: null },
      { id: "off-trd-1", deal_id: dealId, kind: "trade_in", amount: 4850000, terms: "Trade-in value for your 2024 HiLux SR5, subject to physical inspection at handover. We pay out your Pepper Money loan directly at settlement.", expires: t + 5 * 86400, created: t - 2 * 86400 + 600, accepted: null },
    ],
    messages: [
      msg(CUSTOMER.id, CUSTOMER.name, "Hi, is the Tucson Highlander still available? We're in Brisbane and would need it delivered.", t - 3 * 86400),
      msg(sp.id, sp.name, `Hi Moses, ${sp.name} from ${sp.dealer} here. Yes, the Highlander is available in Pearl White. I've sent you a drive-away price, a delivery quote to Brisbane and a trade-in figure for your HiLux.`, t - 2 * 86400),
    ],
  };
}

let cache: State | null = null;
function load(): State {
  if (cache) return cache;
  try {
    const raw = memberStorage().getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s.v === 1) return (cache = s);
    }
  } catch { /* fall through to seed */ }
  cache = seed();
  save();
  return cache;
}
function save() {
  try { memberStorage().setItem(KEY, JSON.stringify(cache)); } catch { /* preview only */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}
export function resetPreview() {
  cache = seed();
  save();
}

class GatewayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new GatewayError(status, message); };

// ── Rules shared with gateway/main.py ──────────────────────────────────────
const CLOSED: DealStatus[] = ["Completed", "Cancelled"];
const OPEN: DealStatus[] = ["Requested", "Offer accepted", "Test drive requested", "Test drive completed"];
const DEPOSIT_STAGES: DealStatus[] = ["Offer accepted", "Test drive requested", "Test drive completed", "Contract pending"];
const accepted = (s: State, deal: string) => Object.fromEntries(s.offers.filter((o) => o.deal_id === deal && o.accepted).map((o) => [o.kind, o.amount])) as Partial<Record<OfferKind, number>>;
const netOf = (a: Partial<Record<OfferKind, number>>) => (a.vehicle ?? 0) - (a.trade_in ?? 0) + (a.delivery ?? 0) + (a.aftermarket ?? 0);

function getDeal(s: State, id: string) {
  return s.deals.find((d) => d.id === id) ?? fail(404, "Deal unavailable");
}
function event(s: State, deal: string, text: string, author = CUSTOMER.id, author_name = CUSTOMER.name) {
  s.messages.push({ id: uid("evt"), deal_id: deal, author, author_name, body: text, attachment: null, meeting: null, created: now(), kind: "event" });
}
function say(s: State, deal: string, who: { id: string; name: string }, body: string) {
  s.messages.push({ id: uid("msg"), deal_id: deal, author: who.id, author_name: who.name, body, attachment: null, meeting: null, created: now(), kind: "message" });
}
function addOffer(s: State, deal: string, kind: OfferKind, amount: number, terms: string, hours = 72) {
  s.offers.push({ id: uid("off"), deal_id: deal, kind, amount: Math.round(amount), terms, expires: now() + hours * 3600, created: now(), accepted: null });
}
function schedule(s: State, ms: number, kind: string, deal: string, data?: Record<string, unknown>) {
  s.jobs.push({ due: Date.now() + ms, kind, deal, data });
}

function view(s: State, d: DealRec): ApDeal {
  const offers = s.offers.filter((o) => o.deal_id === d.id);
  const acc = accepted(s, d.id);
  const v = d.vehicle_id ? s.vehicles.find((x) => x.id === d.vehicle_id) : undefined;
  const deposits = s.deposits.filter((p) => p.deal_id === d.id).map(({ deal_id: _x, ...p }) => p);
  const grant = d.broker_org ? s.grants.find((g) => g.broker_org === d.broker_org && g.active) : undefined;
  const openDeposit = deposits.some((p) => ["requires_payment", "processing", "succeeded"].includes(p.state));
  return {
    id: d.id, customer_id: CUSTOMER.id, dealer_org: d.dealer_org, dealer_name: dealerName(d.dealer_org, s.vehicles),
    broker_org: d.broker_org, broker_name: d.broker_org ? PREVIEW_BROKER.name : null, broker_authority: grant?.authority ?? null,
    vehicle_id: d.vehicle_id,
    vehicle: v ? { title: `${v.year} ${v.make} ${v.model} ${v.variant}`.trim(), photo: v.photos[0] ?? null, price_cents: v.price_cents, odometer: v.odometer, fuel: v.fuel, status: v.status, location: v.location } : null,
    brief: d.brief, trade_in: d.trade_in, status: d.status, created: d.created, order_type: d.order_type, spec: d.spec,
    offers: offers.map((o) => ({ ...o, accepted_by_name: o.accepted ? CUSTOMER.name : null })),
    messages: s.messages.filter((m) => m.deal_id === d.id).sort((a, b) => a.created - b.created)
      .map((m) => ({ ...m, author_role: m.author === CUSTOMER.id ? "customer" : m.author.startsWith("staff:") ? "broker" : "dealer" })),
    documents: s.documents.filter((x) => x.deal_id === d.id).map(({ deal_id: _y, ...x }) => x),
    deposits,
    summary: { currency: "AUD", vehicle_cents: acc.vehicle ?? null, trade_in_cents: acc.trade_in ?? 0, delivery_cents: acc.delivery ?? 0, aftermarket_cents: acc.aftermarket ?? 0, net_cents: netOf(acc) },
    viewer: "customer", finance: null,
    can: {
      accept: !CLOSED.includes(d.status), decline: !CLOSED.includes(d.status),
      purchase: acc.vehicle !== undefined && ["Offer accepted", "Test drive completed"].includes(d.status),
      deposit: acc.vehicle !== undefined && DEPOSIT_STAGES.includes(d.status) && !openDeposit,
      offer: false, stage: false, variation: false,
    },
  };
}

// ── Simulated counterparties (preview only) ────────────────────────────────
function tradeEstimate(text: string) {
  const expected = Number((text.match(/expect(?:ing)?[^$\d]*\$?\s?([\d,]{4,})/i)?.[1] ?? "").replace(/,/g, ""));
  if (expected) return Math.round((expected * 0.95) / 100) * 100 * 100;
  const year = Number(text.match(/\b(19|20)\d{2}\b/)?.[0] ?? 2018);
  const km = Number((text.match(/([\d,]+)\s*km/i)?.[1] ?? "80000").replace(/,/g, ""));
  return Math.max(3000, Math.min(80000, 14000 + (year - 2015) * 2600 - km * 0.05)) * 100;
}

function runJob(s: State, j: Job) {
  const d = s.deals.find((x) => x.id === j.deal);
  if (!d || CLOSED.includes(d.status)) return;
  const sp = salesperson(d.dealer_org, s.vehicles);
  const v = d.vehicle_id ? s.vehicles.find((x) => x.id === d.vehicle_id) : undefined;
  const interstate = !(v ? v.location : dealerName(d.dealer_org, s.vehicles)).includes(CUSTOMER.state);
  switch (j.kind) {
    case "dealer.ack": {
      const what = d.order_type === "factory" ? `your ${d.spec?.make} ${d.spec?.model} build` : d.order_type === "sourcing" ? "what you're looking for" : `the ${v?.year} ${v?.make} ${v?.model}`;
      say(s, d.id, sp, `Hi ${CUSTOMER.first}, ${sp.name} from ${sp.dealer}. Thanks for your request about ${what}. I'm putting an offer together now.`);
      break;
    }
    case "dealer.offer": {
      if (d.order_type === "factory" && d.spec) {
        const total = d.spec.max_price_cents ?? 6000000;
        addOffer(s, d.id, "vehicle", total - 75000, `Factory order: ${d.spec.make} ${d.spec.model} ${d.spec.variant ?? ""}, ${d.spec.colour ?? "colour to confirm"}${d.spec.options?.length ? `, with ${d.spec.options.join(", ")}` : ""}. Estimated build and delivery 8 to 14 weeks. Price is drive-away; $750 dealer discount applied.`, 168);
      } else if (d.order_type === "sourcing") {
        const budget = Number(d.spec?.max_price_cents ?? 5500000);
        addOffer(s, d.id, "vehicle", Math.round(budget * 0.97), `Sourced to your brief: ${d.spec?.make || "matching"} ${d.spec?.model || "vehicle"} ${d.spec?.variant ?? ""} located through our dealer network. Full listing, photos, PPSR and logbook sent on acceptance. Subject to final inspection.`, 120);
      } else if (v) {
        addOffer(s, d.id, "vehicle", v.condition === "New" ? v.price_cents : v.price_cents - 50000, `Drive-away price for ${v.year} ${v.make} ${v.model} ${v.variant}, VIN ending ${v.vin.slice(-6)}. Vehicle reserved for you once accepted.`);
      }
      if (interstate) addOffer(s, d.id, "delivery", 129000, `Covered transport to ${CUSTOMER.city} ${CUSTOMER.state}, 5 to 8 business days, transit insurance included.`);
      if (d.trade_in.trim()) schedule(s, 2500, "dealer.trade", d.id);
      break;
    }
    case "dealer.trade":
      addOffer(s, d.id, "trade_in", tradeEstimate(d.trade_in), "Trade-in value subject to physical inspection at handover. If there's finance owing, we pay it out directly at settlement.", 120);
      say(s, d.id, sp, "I've also added a trade-in figure based on the details you gave. It's subject to a quick inspection when you pick up.");
      break;
    case "dealer.revise": {
      const prev = s.offers.find((o) => o.id === j.data?.offer);
      if (!prev) break;
      const revisions = s.offers.filter((o) => o.deal_id === d.id && o.kind === prev.kind).length;
      if (revisions >= 2) { say(s, d.id, sp, "I've checked with my manager and that's the best we can do on this one. Happy to keep it open if you'd like to think it over."); break; }
      const better = prev.kind === "trade_in" ? prev.amount * 1.03 : prev.amount * 0.98;
      addOffer(s, d.id, prev.kind, Math.round(better / 10000) * 10000, `Revised ${prev.kind.replace("_", "-")} offer after your feedback. ${prev.terms}`);
      say(s, d.id, sp, `Understood. I've sent a revised ${prev.kind === "trade_in" ? "trade-in" : prev.kind} offer of ${money(Math.round(better / 10000) * 10000)}.`);
      break;
    }
    case "reply": {
      const text = String(j.data?.text ?? "").toLowerCase();
      if (d.broker_org && (text.includes("@sarah") || text.includes("finance") || text.includes("loan") || text.includes("repayment"))) {
        say(s, d.id, { id: PREVIEW_BROKER.personId, name: PREVIEW_BROKER.person }, "Hi Moses, Sarah here. I can see this deal and the accepted figures. I'll update your loan to match the final package and let you know if anything changes with the lender.");
      } else if (text.includes("test drive") || text.includes("drive")) {
        say(s, d.id, sp, "Happy to arrange a test drive. Use the Book test drive button and pick a time; I'll confirm it straight back.");
      } else if (text.includes("price") || text.includes("discount") || text.includes("better")) {
        say(s, d.id, sp, "The price in the offer is our best drive-away figure. If you'd like to counter, decline the offer with your reason and I'll see what I can do.");
      } else {
        say(s, d.id, sp, `Thanks ${CUSTOMER.first}, noted. I'll come back to you shortly.`);
      }
      break;
    }
    case "broker.hello":
      say(s, d.id, { id: PREVIEW_BROKER.personId, name: PREVIEW_BROKER.person }, `Hi Moses, Sarah from Lumio Finance. Thanks for sending me this ${v ? `${v.make} ${v.model}` : "vehicle"}. I'll match your loan to the accepted package and confirm the final repayment once the dealer's figures are locked in. Message me here with any finance questions.`);
      break;
    case "testdrive.confirm":
      say(s, d.id, sp, `Booked in: ${j.data?.when ?? "your requested time"}. Bring your licence; the car will be charged and ready.`);
      schedule(s, 5000, "testdrive.done", d.id);
      break;
    case "testdrive.done":
      if (d.status === "Test drive requested") {
        d.status = "Test drive completed";
        event(s, d.id, "Test drive completed: thanks for coming in. (Simulated in this preview.)", sp.id, sp.name);
      }
      break;
    case "purchase.ack":
      say(s, d.id, sp, "Great news, thank you! I'm preparing the contract of sale now. A deposit secures the car while finance settles.");
      break;
    case "deposit.clear": {
      const p = s.deposits.find((x) => x.id === j.data?.payment);
      if (p && p.state === "processing") applyDeposit(s, p, "succeeded");
      break;
    }
  }
}

function applyDeposit(s: State, p: ApDeposit & { deal_id: string }, state: ApDeposit["state"]) {
  const rank = { requires_payment: 0, processing: 1, failed: 2, cancelled: 2, succeeded: 3, refunded: 4 } as const;
  if (rank[state] <= rank[p.state]) fail(409, "Deposit already settled");
  p.state = state;
  p.updated = now();
  const how = p.method === "card" ? "card" : "BECS direct debit";
  const text = {
    processing: `Deposit of ${money(p.amount_cents)} by ${how} is processing. Direct debits usually clear in 2 to 4 business days.`,
    succeeded: `Deposit of ${money(p.amount_cents)} received by ${how}. Held under the dealer's disclosed deposit terms.`,
    failed: `Deposit of ${money(p.amount_cents)} by ${how} did not go through. No money was taken; you can try again.`,
    cancelled: `Deposit request of ${money(p.amount_cents)} was cancelled.`,
    refunded: `Deposit of ${money(p.amount_cents)} was refunded.`,
    requires_payment: "",
  }[state];
  event(s, p.deal_id, `${text} Source: sandbox.`);
}

function tick() {
  const s = load();
  const due = s.jobs.filter((j) => j.due <= Date.now());
  if (!due.length) return;
  s.jobs = s.jobs.filter((j) => j.due > Date.now());
  due.sort((a, b) => a.due - b.due).forEach((j) => runJob(s, j));
  save();
}

const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(value), 220));
/** Read-only calls never save or emit change events (emitting on read would loop with subscribers). */
function read<T>(fn: (s: State) => T): Promise<T> {
  try {
    return delay(fn(load()));
  } catch (e) {
    return Promise.reject(e);
  }
}
/** Mutations save and notify subscribers once. */
function act<T>(fn: (s: State) => T): Promise<T> {
  try {
    const s = load();
    const out = fn(s);
    save();
    return delay(out);
  } catch (e) {
    return Promise.reject(e);
  }
}

export const previewApi: AutopassApi = {
  mode: "preview",
  marketplace: () => read((s) => ({ vehicles: s.vehicles.filter((v) => v.status === "Live") })),
  organisations: () => read((s) => ({
    organisations: [
      ...[...new Set(s.vehicles.map((v) => v.dealer_org))].map((id) => ({ id, name: dealerName(id, s.vehicles), kind: "dealer" as const })),
      { id: PREVIEW_BROKER.org, name: PREVIEW_BROKER.name, kind: "broker" as const },
    ],
  })),
  deals: () => read((s) => ({ deals: s.deals.slice().sort((a, b) => b.created - a.created).map((d) => view(s, d)) })),
  deal: (id) => read((s) => view(s, getDeal(s, id))),
  request: (body) => act((s) => {
    if (!s.vehicles.some((v) => v.dealer_org === body.dealer_org)) fail(422, "Select a dealer");
    const type = body.order_type ?? "enquiry";
    if (type === "enquiry" && body.spec) fail(422, "Use order_type factory or sourcing to send a specification");
    if (type !== "enquiry" && body.vehicle_id) fail(422, "Build and sourcing requests are not tied to listed stock");
    if (type === "factory" && !body.spec) fail(422, "Factory requests need a build specification");
    if (body.vehicle_id && !s.vehicles.some((v) => v.id === body.vehicle_id && v.dealer_org === body.dealer_org && v.status === "Live")) fail(409, "Vehicle unavailable");
    const id = uid("deal");
    s.deals.push({ id, dealer_org: body.dealer_org, broker_org: null, vehicle_id: body.vehicle_id ?? null, brief: body.brief, trade_in: body.trade_in ?? "", status: "Requested", created: now(), order_type: type, spec: body.spec ?? null });
    say(s, id, { id: CUSTOMER.id, name: CUSTOMER.name }, body.brief);
    schedule(s, 1800, "dealer.ack", id);
    schedule(s, 3800, "dealer.offer", id);
    return { id };
  }),
  accept: (dealId, offerId) => act((s) => {
    const d = getDeal(s, dealId);
    if (CLOSED.includes(d.status)) fail(409, "Deal is closed");
    const o = s.offers.find((x) => x.id === offerId && x.deal_id === dealId && !x.accepted && !x.declined && x.expires > now()) ?? fail(409, "Offer unavailable");
    if (s.offers.some((x) => x.deal_id === dealId && x.kind === o.kind && x.accepted)) fail(409, "Offer unavailable");
    if (o.kind === "vehicle" && d.vehicle_id) {
      const v = s.vehicles.find((x) => x.id === d.vehicle_id)!;
      if (v.status !== "Live") fail(409, "This stock has been reserved or sold to another buyer");
      v.status = "Reserved";
    }
    o.accepted = now();
    o.accepted_by = CUSTOMER.id;
    if (d.status === "Requested") d.status = "Offer accepted";
    return { ok: true as const };
  }),
  decline: (dealId, offerId, reason) => act((s) => {
    const d = getDeal(s, dealId);
    if (CLOSED.includes(d.status)) fail(409, "Deal is closed");
    const o = s.offers.find((x) => x.id === offerId && x.deal_id === dealId && !x.accepted && !x.declined) ?? fail(409, "Offer unavailable");
    o.declined = now(); o.declined_by = CUSTOMER.id; o.decline_reason = reason;
    event(s, dealId, `Customer declined the ${o.kind.replace("_", "-")} offer (${money(o.amount)}). Reason: ${reason}`);
    schedule(s, 2500, "dealer.revise", dealId, { offer: o.id });
    return { ok: true as const };
  }),
  message: (dealId, body) => act((s) => {
    getDeal(s, dealId);
    const id = uid("msg");
    s.messages.push({ id, deal_id: dealId, author: CUSTOMER.id, author_name: CUSTOMER.name, body, attachment: null, meeting: null, created: now(), kind: "message" });
    schedule(s, 2200, "reply", dealId, { text: body });
    return { id };
  }),
  uploadDocument: (dealId, file) => act((s) => {
    getDeal(s, dealId);
    if (file.size > 5_000_000) fail(413, "File must be 1 byte to 5 MB");
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(file.name)) fail(422, "PDF, PNG, JPEG or WebP required");
    const id = uid("doc");
    s.documents.push({ id, deal_id: dealId, name: `document:${file.name}`, mime: file.type, state: "clean" });
    return { id, state: "clean" };
  }),
  testDrive: (dealId, note) => act((s) => {
    const d = getDeal(s, dealId);
    if (!["Requested", "Offer accepted"].includes(d.status)) fail(409, "Invalid stage transition");
    d.status = "Test drive requested";
    event(s, dealId, `Test drive requested: ${note}`);
    schedule(s, 2000, "testdrive.confirm", dealId, { when: note });
    return { ok: true as const };
  }),
  cancel: (dealId, note) => act((s) => {
    const d = getDeal(s, dealId);
    if (!OPEN.includes(d.status)) fail(409, "Contact the dealer to cancel after purchase is confirmed");
    d.status = "Cancelled";
    const v = d.vehicle_id ? s.vehicles.find((x) => x.id === d.vehicle_id) : undefined;
    if (v && v.status === "Reserved" && accepted(s, dealId).vehicle !== undefined) v.status = "Live";
    event(s, dealId, `Cancelled: ${note}`);
    return { ok: true as const };
  }),
  purchase: (dealId, note = "") => act((s) => {
    const d = getDeal(s, dealId);
    if (!["Offer accepted", "Test drive completed"].includes(d.status)) fail(409, "Accept a vehicle offer before committing to purchase");
    const acc = accepted(s, dealId);
    if (acc.vehicle === undefined) fail(409, "Accept a vehicle offer before committing to purchase");
    d.status = "Contract pending";
    event(s, dealId, `Purchase confirmed by Customer. Net package ${money(netOf(acc))} (vehicle and extras less trade-in). Contract pending; no payment taken.${note ? " Note: " + note : ""}`);
    schedule(s, 2000, "purchase.ack", dealId);
    return { ok: true as const, status: "Contract pending" };
  }),
  linkBroker: (dealId, brokerOrg) => act((s) => {
    const d = getDeal(s, dealId);
    if (d.broker_org) fail(409, "Broker already linked; contact support to change");
    if (brokerOrg !== PREVIEW_BROKER.org) fail(404, "Broker unavailable");
    d.broker_org = brokerOrg;
    schedule(s, 2000, "broker.hello", dealId);
    return { ok: true as const };
  }),
  brokerAuthority: () => read((s) => ({ grants: s.grants, brokers: [{ id: PREVIEW_BROKER.org, name: PREVIEW_BROKER.name }] })),
  grantBroker: (org, body) => act((s) => {
    if (org !== PREVIEW_BROKER.org) fail(404, "Broker unavailable");
    s.grants = s.grants.filter((g) => g.broker_org !== org);
    s.grants.push({ broker_org: org, broker_name: PREVIEW_BROKER.name, authority: body.authority, max_cents: body.max_price_cents ?? null, aion_consent: Boolean(body.aion_consent), active: true, granted: now() });
    return { ok: true as const };
  }),
  financeScenario: (_dealId, sc) => read(() => {
    const n = (k: string) => Number(sc[k] ?? 0);
    const principal = n("vehicle_cents") + n("delivery_cents") + n("aftermarket_cents") + n("financed_fees_cents") + n("trade_in_payout_cents") - n("trade_in_cents") - n("deposit_cents");
    const r = n("annual_rate_percent") / 1200, months = n("months"), balloon = n("balloon_cents");
    const pay = r ? (principal - balloon / (1 + r) ** months) * r / (1 - (1 + r) ** -months) : (principal - balloon) / months;
    return { financed_cents: principal, monthly_payment_cents: Math.round(pay), balloon_cents: balloon, warning: "Estimate only. Fixed nominal rate with monthly payments; lender fees, rounding and schedules may differ." };
  }),
  insight: (vehicleId) => read((s): ApInsight => {
    const v = s.vehicles.find((x) => x.id === vehicleId) ?? fail(404, "Vehicle unavailable");
    const comps = s.vehicles.filter((x) => x.status === "Live" && x.make === v.make && x.model === v.model);
    return { engine: "deterministic demo, no LLM invoked", anika_ai: {
      comparable_count: comps.length, asking_price_rank: comps.length ? 1 + comps.filter((x) => x.price_cents < v.price_cents).length : null,
      comparison_scope: "Live stock with the same make/model; variant, year, condition and kilometres not adjusted",
      documents: v.documents.map((x) => ({ id: x.id, name: x.name, state: x.state })),
      document_assessment: "Presence only. File contents, PPSR clearance and history have not been verified.",
      next_action: "Review evidence and inspection before making an offer." } };
  }),
  startDeposit: (dealId, amount, method) => act((s): DepositStart => {
    const d = getDeal(s, dealId);
    if (!DEPOSIT_STAGES.includes(d.status)) fail(409, "Accept a vehicle offer before paying a deposit");
    const acc = accepted(s, dealId);
    if (acc.vehicle === undefined) fail(409, "Accept a vehicle offer before paying a deposit");
    if (amount < 10000 || amount > 1000000) fail(422, "Deposit must be between $100 and $10,000");
    const cap = Math.min(1000000, Math.max(0, netOf(acc)));
    if (amount > cap) fail(422, `Deposit can be at most ${money(cap)} for this package`);
    if (s.deposits.some((p) => p.deal_id === dealId && ["requires_payment", "processing", "succeeded"].includes(p.state))) fail(409, "A deposit is already in progress or paid for this deal");
    const id = uid("pay");
    s.deposits.push({ id, deal_id: dealId, amount_cents: amount, method, state: "requires_payment", provider: "sandbox", created: now(), updated: now() });
    return { id, state: "requires_payment", amount_cents: amount, method, provider: "sandbox", client_secret: `sbx_pi_${id}_secret`, publishable_key: "sandbox" };
  }),
  sandboxConfirm: (dealId, paymentId, outcome) => act((s) => {
    const p = s.deposits.find((x) => x.id === paymentId && x.deal_id === dealId) ?? fail(404, "Deposit unavailable");
    applyDeposit(s, p, outcome);
    if (outcome === "processing") schedule(s, 4000, "deposit.clear", dealId, { payment: p.id });
    return { ok: true as const };
  }),
  subscribe(cb) {
    const onEvent = () => cb();
    window.addEventListener(EVENT, onEvent);
    const timer = window.setInterval(tick, 800);
    return () => { window.removeEventListener(EVENT, onEvent); window.clearInterval(timer); };
  },
};

export { GatewayError };
