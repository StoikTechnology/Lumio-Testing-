// Anika Live: current lender metrics from the Anika lender matching agent (anika-agent-1.0).
//
// The agent runs on the same JavaScript lender catalog as match() and adds, per lender product:
//   decision      approve in principle, conditional, needs information, refer, decline
//   outlook       0-100 approval outlook index with a band (strong 75+, good 60+, fair 40+, weak). It is not a
//                 probability: approvalProbability stays null until recorded outcomes calibrate it.
//   pricing       indicative rate, interval, comparison rate including fees, monthly repayment, total cost, and the
//                 method behind the rate (lender grid, position in published range, advertised rate, quote)
//   rank          customer-first ranking on cost, outlook and pricing certainty. Commission is never an input.
//   questions     the facts that could change a lender's decision, in customer words
// Customer copy follows the Anika agent bridge (Anika_Lender_Metrics_Developer_Pack 2026-11-19,
// customer-journey/lumio-integration/anika-agent-bridge.js). Commission and raw fact names are never shown.

import { recommend, factPrompts, AGENT_VERSION } from "./anika-recommendation/agent/anika-agent.mjs";

export { AGENT_VERSION };

const STATUS = {
  approve_in_principle: "Looks likely to be approved",
  conditional: "Likely to suit, with conditions",
  needs_information: "A few more details needed",
  refer: "The lender will review this one",
  decline: "Outside this lender’s criteria",
};
const OUTLOOK = { strong: "Strong", good: "Good", fair: "Fair", weak: "Weak" };
const own = lender => (/s$/.test(lender) ? `${lender}’` : `${lender}’s`);
const BASIS = {
  confirmed_offer: lender => `Rate confirmed by ${lender}`,
  lender_rate_grid: lender => `Rate from ${own(lender)} rate grid for a profile like yours`,
  risk_position_in_published_range: lender => `Rate estimated within ${own(lender)} published range for your profile`,
  headline_plus_peer_spread: lender => `Rate estimated from ${own(lender)} advertised rates`,
  quote_required: lender => `${lender} sets this rate by quote`,
};
const CONFIRMS = {
  bureau: "Your credit check will confirm your credit history",
  equifax: "Your credit check will confirm your credit history",
  bank: "Connecting your bank statements will confirm how your accounts are run",
  open_banking: "Connecting your bank statements will confirm how your accounts are run",
  vehicle_data: "Your vehicle details (rego or VIN) will confirm this",
  abr: "We’ll confirm your ABN with the Australian Business Register",
  accounting: "Connecting your accounting software will confirm this",
};
const ANSWERED_ON_STEPS = "Adding your income, debts and expenses will confirm what you can comfortably repay";
const CUSTOMER_ASKS = new Set(["credit.bankruptcy_ever", "credit.years_since_bankruptcy", "credit.part_ix", "credit.judgement_count"]);
const ASSET_ONLY = new Set(["application.sale_type", "application.balloon_pct", "application.deposit_amount"]);

function youForm(question) {
  return String(question)
    .replace(/^Does the applicant /, "Do you ").replace(/^Is the applicant /, "Are you ").replace(/^Has the applicant /, "Have you ")
    .replace(/^How old is the applicant\?/, "How old are you?")
    .replace(/^Does the customer /, "Do you ").replace(/^Is this a single or joint application\?/, "Are you applying on your own or with someone else?")
    .replace(/the self-employed applicant held/g, "you held").replace(/has the applicant been/g, "have you been").replace(/has the applicant lived/g, "have you lived")
    .replace(/does the applicant hold/g, "do you hold").replace(/since the bankruptcy/g, "since your bankruptcy")
    .replace(/the applicant's/g, "your").replace(/The applicant's/g, "Your").replace(/the applicant/g, "you")
    .replace(/\btheir\b/g, "your").replace(/the credit file/g, "your credit file").replace(/\(enter liabilities and income\)/, "")
    .replace(/\s+\?/, "?").trim();
}
// One customer line per open fact: what will confirm it, or the question in the customer's words.
// Facts with no customer wording are left to the broker and never shown as keys.
function lineFor(fact, question) {
  const source = question?.answeredBy ?? question?.source;
  if (fact.startsWith("bank.")) return CONFIRMS.bank;
  if (fact.startsWith("servicing.") || fact.startsWith("income.net") || fact.startsWith("expenses.")) return ANSWERED_ON_STEPS;
  if (fact.startsWith("credit.") && !CUSTOMER_ASKS.has(fact)) return CONFIRMS.bureau;
  if (CONFIRMS[source]) return CONFIRMS[source];
  const prompt = factPrompts[fact];
  return prompt ? youForm(prompt) : null;
}
/** One open fact in the customer's words (what will confirm it, or the question), or null. Used by AnikaDecision.js. */
export const customerLine = fact => lineFor(fact, null);

const hiddenFor = (fact, product) =>
  (ASSET_ONLY.has(fact) || fact.startsWith("business.")) && String(product).startsWith("personal.");

function questionsFor(row, asked, product) {
  const out = [];
  for (const blocking of row.blockingFacts ?? []) {
    if (hiddenFor(blocking.fact, product)) continue;
    const text = lineFor(blocking.fact, asked.get(blocking.fact));
    if (text && !out.includes(text)) out.push(text);
  }
  return out.slice(0, 3);
}

function firmUpFor(result, product) {
  const line = (result.nextQuestions ?? []).filter(q => !hiddenFor(q.fact, product)).map(q => lineFor(q.fact, q)).find(Boolean);
  const firm = { [CONFIRMS.bank]: "Connecting your bank statements", [CONFIRMS.bureau]: "Your credit check", [ANSWERED_ON_STEPS]: "Adding your income, debts and expenses",
    [CONFIRMS.vehicle_data]: "Your vehicle details (rego or VIN)", [CONFIRMS.abr]: "Confirming your ABN with the Australian Business Register",
    [CONFIRMS.accounting]: "Connecting your accounting software" };
  return !line ? "" : line.endsWith("?") ? ` One answer would firm up your matches: ${line}` : firm[line] ? ` ${firm[line]} will firm up your matches.` : ` ${line}.`;
}
// Anika's message. `top` is the first lender the customer actually sees, so the message never names a lender
// that isn't on screen.
export function summaryLine(assessed, top, firmUp = "") {
  if (!top) return null;
  const rate = Number.isFinite(top.rate) ? ` at an estimated ${top.rate.toFixed(2)}% p.a` : "";
  return `I checked each lender’s rules for ${assessed} loan${assessed === 1 ? "" : "s"}, estimated your rate with each, and ranked them on cost and how likely approval is. `
    + `${top.lender} is my top pick${rate}.${firmUp}`;
}
function summaryFor(result, product) {
  const top = result.recommendations?.[0];
  return top ? summaryLine(result.lenders.length, { lender: top.lender, rate: top.pricing?.rate }, firmUpFor(result, product)) : null;
}

const norm = text => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// The rail's lenders come from the journey's Python engine; the agent works on the JavaScript catalog. Pair them by
// lender id (from the logo registry, which knows both spellings), preferring the same product name, otherwise the
// lender's best-ranked product.
export function agentFor(lenderId, productName, review) {
  if (!lenderId || !review?.rows?.length) return null;
  const rows = review.rows.filter(row => row.lenderId === lenderId && row.agent);
  if (!rows.length) return null;
  const wanted = norm(String(productName ?? "").split(" / ")[0]);
  const same = wanted && rows.find(row => norm(row.product) === wanted || norm(row.product).includes(wanted) || wanted.includes(norm(row.product)));
  const ranked = rows.filter(row => row.agent.status !== "decline").sort((a, b) => (b.agent.rankScore ?? -1) - (a.agent.rankScore ?? -1));
  const row = same ?? ranked[0] ?? rows[0];
  const ev = review.ev?.byId?.[row.id];
  return ev ? { ...row.agent, ev: { ...ev, mode: review.ev.mode, kind: review.ev.kind } } : row.agent;
}

// Electric vehicle pricing. The agent doesn't report which discounts it applied, so Anika runs the same application
// once more with the other powertrain and compares each lender's rate:
//   applied    the customer said electric or plug in hybrid: what each lender takes off compared with petrol
//   potential  the customer hasn't said yet: which lenders would price an electric vehicle lower
//   none       petrol, diesel or a hybrid you don't plug in, or not a vehicle loan
const EV_PRODUCTS = ["asset.vehicle", "commercial.vehicle.light"];
const AS_PETROL = { "asset.powertrain": "combustion", "asset.is_green": false, "asset.is_battery_electric": false };
const AS_ELECTRIC = { "asset.powertrain": "bev", "asset.is_green": true, "asset.is_battery_electric": true };

export function evComparison(customer, asOf, review, pricingFacts = {}) {
  if (!EV_PRODUCTS.includes(customer["application.product"]) || !review?.rows?.length) return { mode: "none", count: 0, byId: {} };
  const green = customer["asset.is_green"] === true;
  if (customer["asset.powertrain"] && !green) return { mode: "none", count: 0, byId: {} };
  const other = agentReview({ ...customer, ...(green ? AS_PETROL : AS_ELECTRIC) }, asOf, pricingFacts);
  const otherById = new Map(other.rows.map(row => [row.id, row.agent]));
  const byId = {};
  let best = null;
  for (const row of review.rows) {
    const mine = green ? row.agent : otherById.get(row.id);   // electric pricing
    const petrol = green ? otherById.get(row.id) : row.agent; // petrol or diesel pricing
    if (!mine || !petrol || mine.status === "decline" || mine.rate == null || petrol.rate == null) continue;
    const rateDiff = Math.round((petrol.rate - mine.rate) * 100) / 100;
    if (rateDiff < 0.01) continue;
    const monthly = mine.monthlyRepayment != null && petrol.monthlyRepayment != null ? Math.round(petrol.monthlyRepayment - mine.monthlyRepayment) : null;
    byId[row.id] = { rateDiff, monthly, petrolRate: petrol.rate, evRate: mine.rate };
    if (!best || rateDiff > best.rateDiff) best = { ...byId[row.id], lender: row.lender };
  }
  return {
    mode: green ? "applied" : "potential",
    kind: !green || customer["asset.is_battery_electric"] ? "electric vehicle" : "plug in hybrid",
    count: new Set(Object.keys(byId).map(id => review.rows.find(row => row.id === id)?.lenderId)).size,
    best, byId,
  };
}

// Identical answers give identical results (the agent is deterministic), so reuse them.
const cache = new Map();

export function agentReview(customer, asOf, pricingFacts = {}) {
  const args = {
    customer, asOf, mode: "broker_review", preference: "balanced",
    evidence: { verified: false },
    // Live estimates: the 12 facts most lenders are waiting on. pricingFacts: pricing inputs that aren't policy
    // facts (total assets), from AnikaLiveFacts.pricingExtras.
    options: { probe: true, whatIf: false, maxFacts: 12, pricingFacts },
  };
  const key = JSON.stringify(args);
  let result = cache.get(key);
  if (!result) {
    result = recommend(args);
    cache.set(key, result);
    if (cache.size > 16) cache.delete(cache.keys().next().value);
  }
  if (result.outcome !== "evaluated") return { result, rows: [], summary: null };
  const product = customer["application.product"];
  const ranks = new Map(result.recommendations.map(rec => [`${rec.lenderId}|${rec.productId}`, rec.rank]));
  const asked = new Map((result.nextQuestions ?? []).map(q => [q.fact, q]));
  const rows = result.lenders.map(row => {
    const status = row.decision?.status;
    const rank = ranks.get(`${row.lenderId}|${row.productId}`) ?? null;
    const pricing = row.pricing ?? {};
    const calibrated = row.approvalProbability?.calibrated === true && Number.isFinite(row.approvalProbability?.value) && status !== "decline";
    return {
      id: `${row.lenderId}-${row.productId}`,
      lenderId: row.lenderId, lender: row.lender, product: row.product, productId: row.productId,
      agent: {
        rank, pick: rank === 1, rankScore: row.rankScore ?? null, status, statusLabel: STATUS[status] ?? null,
        outlook: row.outlook && status !== "decline" ? { score: row.outlook.score, band: row.outlook.band, label: OUTLOOK[row.outlook.band] ?? null } : null,
        approvalProbability: calibrated ? row.approvalProbability.value : null,
        rate: Number.isFinite(pricing.rate) && status !== "decline" ? pricing.rate : null,
        interval: Array.isArray(pricing.interval) ? pricing.interval : null,
        comparisonRate: Number.isFinite(pricing.comparisonRate) ? pricing.comparisonRate : null,
        monthlyRepayment: Number.isFinite(pricing.monthlyRepayment) ? pricing.monthlyRepayment : null,
        totalCost: Number.isFinite(pricing.totalCost) ? pricing.totalCost : null,
        method: pricing.method ?? "quote_required", certainty: pricing.certainty ?? null,
        rateBasis: (BASIS[pricing.method] ?? BASIS.quote_required)(row.lender),
        questions: status === "decline" ? [] : questionsFor(row, asked, product),
        why: status === "decline" ? row.decision?.why ?? null : null,
      },
      balloonReview: (row.referrals ?? []).some(reason => reason.code === "FIRSTMAC_TMD_BALLOON_REVIEW"),
      state: row.decision?.policyState,
    };
  });
  return {
    result, rows, summary: summaryFor(result, product), assessed: result.lenders.length, firmUp: firmUpFor(result, product),
    counts: result.decisionCounts ?? {},
    meta: { agentVersion: result.agentVersion, catalogFingerprint: result.catalogFingerprint, asOf: result.asOf, ms: result.diagnostics?.ms },
  };
}
