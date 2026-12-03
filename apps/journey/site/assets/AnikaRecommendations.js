import { directorCreditFacts } from "./DirectorCreditProfile.js";
import { rankCustomerOffers } from "./CustomerOfferRanking.js";
import { reviewProspa } from "./ProspaPolicyReview.js";
import { lenderRepaymentEstimate } from "./LenderRepaymentEstimate.js";
import { lenderLogo, lenderLogos } from "./LenderLogoRegistry.js";
import { needsStructureQuote } from "./CommercialFinanceStructures.js";
import { match } from "./anika-recommendation/agent/match.mjs";
import { lenderMetrics } from "./AnikaLenderMetrics.js";
import { agentReview, evComparison } from "./AnikaLiveAgent.js";
import { powertrainFacts } from "./VehiclePowertrainFacts.js";
import { commercialProduct, assetPricingFacts, businessPricingFacts } from "./JourneyPricingFacts.js";
import { profileFacts, pricingExtras, FACT_WORDS } from "./AnikaLiveFacts.js";
import { mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";

const { useEffect, useRef, useState } = interop(reactModule(), 1);
const { jsx, jsxs } = jsxRuntime();
const routes = {
  car: "asset.vehicle", caravan: "asset.caravan_motorhome", motorhome: "asset.caravan_motorhome",
  motorbike: "asset.motorcycle", bizunsecured: "commercial.unsecured",
};
const residency = { citizen: "au_citizen", pr: "permanent_resident", visa: "temporary_visa" };
const employment = {
  "full-time": "payg_full_time", "part-time": "payg_part_time", casual: "casual",
  contract: "contract", "self-employed": "self_employed", other: "other",
};
const frequencies = { weekly: 52, fortnightly: 26, monthly: 12, annually: 1 };
const numeric = value => value == null || String(value).trim() === "" ? null : Number(String(value).replace(/[$,\s]/g, ""));

// What the loan is for, in the lenders' policy words (several lenders only lend for some purposes). A debt consolidation
// loan with money left over also carries what the rest is for.
const PURPOSE = { renovation: "home_improvement", debt: "debt_consolidation", travel: "travel", wedding: "wedding", education: "education",
  gap: "other_personal", medical: "medical_dental", furnishing: "household_furnishings", vehicle: "vehicle_purchase", solar: "green_solar",
  other: "other_personal", emergency: "other_personal" };
const BUSINESS_PURPOSE = { workingcapital: "working_capital", cashflow: "working_capital", stock: "stock", expansion: "business_growth",
  fitout: "business", marketing: "business_growth", atodebt: "tax_debt", refinance: "business", other: "business" };
function loanPurposes(state, product) {
  if (String(product).startsWith("asset.")) return ["vehicle_purchase"];
  if (/^commercial\.(vehicle|equipment)/.test(String(product))) return ["plant_equipment"];
  if (product === "commercial.unsecured") return [BUSINESS_PURPOSE[state.businessPurpose] ?? "business"];
  if (!String(product).startsWith("personal.") || !PURPOSE[state.purpose]) return null;
  const out = [PURPOSE[state.purpose]];
  const rest = state.purpose === "debt" ? PURPOSE[state.consolidationSurplusUse] : null;
  if (rest && !out.includes(rest)) out.push(rest);
  return out;
}

export function recommendationFacts(state, now = new Date()) {
  const current = lenderMetrics(state, now);
  const assetClass = ["primary", "secondary", "tertiary"].includes(state.equipmentClass) ? state.equipmentClass : null;
  // Business vehicles and equipment: the asset type and a truck's GVM pick light, medium or heavy (JourneyPricingFacts.js)
  const product = routes[state.loanType] ?? (["equipment", "bizvehicle"].includes(state.loanType)
    ? commercialProduct(state)
    : state.loanType === "personal" && state.securityType !== "digital"
      ? `personal.${state.securityType === "secured" ? "secured" : "unsecured"}` : null);
  const income = (state.incomeTypes ?? []).map(type => state.incomeEntries?.[type]).reduce((total, entry) => {
    const amount = numeric(entry?.amount);
    return total + (amount > 0 ? amount * (frequencies[entry.frequency] ?? 0) : 0);
  }, 0);
  const year = state.vehicleFound === true ? numeric(state.vehicle?.year) : null;
  const latest = now.getUTCFullYear() - Number(now.getUTCMonth() < 6);
  const turnover = state.businessFinancials?.financialYearEnd === String(latest) ? numeric(state.businessFinancials.turnover) : null;
  const fact = {
    ...(current.commercial ? directorCreditFacts(state) : {}),
    "application.product": product,
    "application.loan_amount": current.amount > 0 ? current.amount : null,
    "application.term_months": Number.isInteger(current.termMonths) && current.termMonths > 0 ? current.termMonths : null,
    "application.deposit_amount": current.depositAmount,
    "application.balloon_pct": ["car", "caravan", "motorhome", "motorbike"].includes(state.loanType)
      ? numeric(state.balloonPct) : null,
    "application.sale_type": current.channel,
    "asset.purchase_price": current.purchasePrice > 0 ? current.purchasePrice : null,
    "asset.age_at_start_years": Number.isFinite(year) ? now.getUTCFullYear()-year : null,
    "asset.age_at_end_years": Number.isFinite(year) && current.termMonths>0 ? now.getUTCFullYear()-year+current.termMonths/12 : null,
    "asset.build_year": Number.isInteger(year) && year >= 1900 && year <= now.getUTCFullYear() ? year : null,
    "asset.type": current.assetType,
    // New, demo or used (lenders price new cars and new green cars differently), and the vehicle's powertrain.
    "asset.condition": ["car", "caravan", "motorhome", "motorbike", "bizvehicle", "equipment"].includes(state.loanType)
      && ["new", "demo", "used"].includes(state.vehicleCondition) ? state.vehicleCondition : null,
    ...powertrainFacts(state),
    "application.purposes": loanPurposes(state, product),
    "applicant.residency_status": residency[state.residency],
    "employment.type": employment[state.employmentTypes?.[0]],
    "income.gross_annual": income > 0 ? income : null,
    "business.abn_months": current.commercial?.abnMonths,
    "business.gst_months": current.commercial?.gstMonths,
    "business.gst_registered": current.commercial?.gstRegistered,
    "business.director_homeowner": current.commercial && typeof state.directorPropertyOwner === "boolean" ? state.directorPropertyOwner : null,
    "business.annual_turnover": current.commercial && turnover >= 0 ? turnover : null,
    // Everything else the customer has entered, for the risk-based price (AnikaLiveFacts.js).
    ...profileFacts(state, current, now),
    // Asset type, GVM, asset age, security vehicle, deposit share: the same facts the server engine builds.
    ...assetPricingFacts(state, current, now),
    ...businessPricingFacts(state, now),
  };
  // A business loan is priced on the business and its directors (as on the server): the applicant's own job and pay
  // don't enter a commercial lender's price.
  if (current.commercial) for (const key of Object.keys(fact)) if (/^(employment|income)\./.test(key)) delete fact[key];
  return Object.fromEntries(Object.entries(fact).filter(([, value]) => value != null));
}

const labels = {
  "business.director_min_score": "director Equifax scores",
  "business.additional_director_min_score": "other director Equifax scores",
  "applicant.age": "date of birth",
  "applicant.residency_status": "residency",
  "employment.type": "employment type",
  "income.gross_annual": "income",
  "business.annual_turnover": "business sales",
  "business.abn_months": "ABN registration date",
  "business.gst_registered": "GST registration",
  "asset.type": "asset type",
  "asset.gvm_tonnes": "the truck's GVM",
  "asset.build_year": "asset year",
  "asset.age_at_start_years": "asset year",
  "application.balloon_pct": "balloon payment preference",
  "application.sale_type": "purchase channel",
  "application.loan_amount": "loan amount",
  "application.term_months": "loan term",
};

// Supplementary review programs (commercial reviews, MONEYME updates, Prospa) sit outside the core catalog.
function supplementaryReviews(result, customer) {
  return (result.commercialPolicyReviews??[]).filter(row=>!result.matches.some(item=>item.productId===row.programId)).map(row=>({
    id:row.programId,lenderId:row.lender==="ScotPac"?"scotpac":row.lender==="Westpac"?"westpac":"flexicommercial",
    lender:row.lender,product:row.programId.replaceAll("_"," "),state:row.state,missing:[],
  })).concat((result.moneymePolicyReviews??[]).map(row=>({
    id:row.productId+"-update",lenderId:"moneyme",lender:"MONEYME",product:row.productId.replaceAll("_"," "),
    state:row.state,missing:[],availableFrom:row.availableFrom
  }))).concat(reviewProspa(customer));
}

// The policy-only check used before the agent; still used if the agent can't run.
function policyRows(result, customer) {
  return result.matches.map(row => ({
    id: `${row.lenderId}-${row.productId}`,
    lender: row.lender,
    lenderId: row.lenderId,
    product: row.product,
    state: row.state,
    repayment: lenderRepaymentEstimate(row, customer),
    approvalValue: row.approvalProbability?.value ?? null,
    balloonReview: (row.policyChecks?.referrals??[]).some(reason => reason.code === "FIRSTMAC_TMD_BALLOON_REVIEW"),
    missing: [...new Set(row.missingFacts.map(key => labels[key]??key.replaceAll("_"," ").split(".").at(-1)))].slice(0, 3),
  }));
}

export function reviewRecommendations(customer, now = new Date()) {
  return liveReview(customer, now).rows;
}

export function liveReview(customer, now = new Date(), extras = {}) {
  if (!customer["application.product"]) return { rows: [] };
  const asOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane", year:"numeric", month:"2-digit", day:"2-digit" }).format(now);
  const result = match({ customer, mode: "broker_review", asOf });
  let review = null;
  try { review = agentReview(customer, asOf, extras); }
  catch (error) { console.warn("[anika] agent unavailable, policy check shown:", error?.message ?? error); }
  if (!review?.rows?.length) return { rows: policyRows(result, customer).concat(supplementaryReviews(result, customer)) };
  return { rows: review.rows.concat(supplementaryReviews(result, customer)), summary: review.summary, counts: review.counts, meta: review.meta };
}

/** What moved between two Anika Live results: the answers that changed (in the customer's words) and each lender's
 *  rate before and after. Lenders whose rate didn't move by at least 0.01% p.a. are left out. */
export function liveChange(before, after) {
  if (!before?.rows?.length || !after?.rows?.length || before.key === after.key) return null;
  const was = { ...JSON.parse(before.key).facts, ...JSON.parse(before.key).extras };
  const now = { ...JSON.parse(after.key).facts, ...JSON.parse(after.key).extras };
  const words = [...new Set(Object.keys({ ...was, ...now })
    .filter(fact => JSON.stringify(was[fact]) !== JSON.stringify(now[fact]))
    .map(fact => FACT_WORDS[fact]).filter(Boolean))];
  const rates = new Map(before.rows.filter(row => Number.isFinite(row.agent?.rate)).map(row => [row.id, row.agent.rate]));
  const byId = {};
  for (const row of after.rows) {
    const from = rates.get(row.id), to = row.agent?.rate;
    if (Number.isFinite(from) && Number.isFinite(to) && Math.abs(to - from) >= 0.005) byId[row.id] = { from, to, diff: Math.round((to - from) * 100) / 100 };
  }
  return Object.keys(byId).length ? { words, byId, at: Date.now() } : null;
}

function withChange(review, change) {
  if (!change) return review;
  return { ...review, change, rows: review.rows.map(row => change.byId[row.id] && row.agent
    ? { ...row, agent: { ...row.agent, rateChange: change.byId[row.id] } } : row) };
}

/** Anika Live: reprices every lender as the customer answers each question (300 ms after the last keystroke). */
export function useAnikaLive(state) {
  const key = JSON.stringify({ facts: recommendationFacts(state), extras: pricingExtras(state) });
  const [review, setReview] = useState(null);
  const last = useRef(null);      // the last result with lenders, to show what each new answer changed
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const { facts: customer, extras } = JSON.parse(key);
        if (!customer["application.product"]) { setReview({ key, rows: [] }); return; }
        const asOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
        const next = { key, ...agentReview(customer, asOf, extras) };
        const change = liveChange(last.current, next);
        // Keep the last change on screen until another answer moves a rate.
        const shown = withChange(next, change ?? (last.current?.change && next.rows.length ? last.current.change : null));
        if (next.rows.length) last.current = shown;
        setReview(shown);
      } catch (error) {
        console.warn("[anika] live metrics unavailable:", error?.message ?? error);
        setReview({ key, rows: [], error: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [key]);
  // Electric vehicle comparison: a second agent run, started just after the main result is on screen.
  useEffect(() => {
    if (!review || review.key !== key || !review.rows?.length || review.ev !== undefined) return;
    const timer = setTimeout(() => {
      let ev = null;
      try {
        const asOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
        const { facts, extras } = JSON.parse(key);
        ev = evComparison(facts, asOf, review, extras);
      } catch (error) { console.warn("[anika] electric vehicle comparison unavailable:", error?.message ?? error); }
      setReview(previous => previous?.key === key ? { ...previous, ev } : previous);
    }, 450);
    return () => clearTimeout(timer);
  }, [review, key]);
  return review;
}

const pa = value => `${value.toFixed(2)}% p.a.`;

const listWords = words => words.length <= 1 ? words[0] ?? "" : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** "Rates updated" at the top of Anika Live: what the customer just changed and how the top lenders' rates moved.
 *  `shown` are the rail's lenders, in rail order. Announced politely to screen readers. */
export function AnikaLiveChange({ change, shown = [] }) {
  if (!change) return null;
  const moved = shown.filter(lender => lender.agent?.rateChange);
  if (!moved.length) return null;
  const down = moved.filter(lender => lender.agent.rateChange.diff < 0).length;
  const up = moved.length - down;
  const head = moved.slice(0, 3).map(lender => {
    const c = lender.agent.rateChange;
    return `${lender.displayName ?? lender.lender} ${c.from.toFixed(2)}% → ${c.to.toFixed(2)}%`;
  }).join(" · ");
  const what = change.words.length ? `after ${listWords(change.words.slice(0, 3))}` : "with your latest answers";
  const direction = down && !up ? "lower" : up && !down ? "higher" : "updated";
  return jsxs("div", { className: `al-live-change is-${direction === "lower" ? "down" : direction === "higher" ? "up" : "mixed"}`, role: "status", "aria-live": "polite", children: [
    jsx("strong", { children: direction === "updated" ? `Rates updated ${what}` : `Rates ${direction} ${what}` }),
    jsx("span", { children: head }),
  ] }, change.at);
}

/** The change in one lender's rate since the customer's last answer, next to the rate on its card. */
export function AnikaRateChange({ change }) {
  if (!change) return null;
  const down = change.diff < 0;
  return jsx("span", { className: `al-rate-change ${down ? "is-down" : "is-up"}`,
    title: `Was ${change.from.toFixed(2)}% p.a. before your last answer`,
    "aria-label": `${down ? "Down" : "Up"} ${Math.abs(change.diff).toFixed(2)}% since your last answer`,
    children: `${down ? "▼" : "▲"} ${Math.abs(change.diff).toFixed(2)}%` });
}

/** Anika's electric vehicle note at the top of the Anika Live rail. `shown` are the rail's lenders, so the note only
 *  counts and names lenders the customer can see. */
export function AnikaEvNote({ ev, shown = [] }) {
  if (!ev || ev.mode === "none") return null;
  const onRail = shown.filter(lender => lender.agent?.ev);
  const best = onRail.reduce((top, lender) => !top || lender.agent.ev.rateDiff > top.rateDiff
    ? { ...lender.agent.ev, lender: lender.displayName ?? lender.lender } : top, null);
  ev = { ...ev, count: onRail.length };
  const lenders = `${ev.count} of these lender${ev.count === 1 ? "" : "s"}`;
  if (ev.mode === "applied") {
    return jsxs("div", { className: "al-ev-note is-applied", role: "note", children: [
      jsx("strong", { children: `${ev.kind === "plug in hybrid" ? "Plug in hybrid" : "Electric vehicle"} rates included` }),
      jsx("p", { children: ev.count
        ? `${lenders} ${ev.count === 1 ? "prices" : "price"} your ${ev.kind} lower than petrol or diesel, up to ${best.rateDiff.toFixed(2)}% p.a. less with ${best.lender}${best.monthly ? `, about $${best.monthly.toLocaleString("en-AU")} a month less` : ""}. The lender checks the vehicle before confirming.`
        : `None of these lenders has a lower rate for your ${ev.kind} right now. Your rates are the same as for petrol or diesel.` }),
    ] });
  }
  if (!ev.count) return null;
  return jsxs("div", { className: "al-ev-note is-potential", role: "note", children: [
    jsx("strong", { children: "Buying electric?" }),
    jsx("p", { children: `${lenders} ${ev.count === 1 ? "offers a" : "offer"} lower ${ev.count === 1 ? "rate" : "rates"} for electric vehicles, up to ${best.rateDiff.toFixed(2)}% p.a. less. Tell me what powers the vehicle on Loan details and I’ll include them.` }),
  ] });
}

/** One line on a lender card: that lender's electric vehicle rate. */
export function AnikaEvSaving({ ev }) {
  if (!ev) return null;
  const text = ev.mode === "applied"
    ? `${ev.kind === "plug in hybrid" ? "Plug in hybrid" : "Electric vehicle"} rate: ${ev.rateDiff.toFixed(2)}% lower${ev.monthly ? ` · $${ev.monthly.toLocaleString("en-AU")} a month less` : ""}`
    : `If it’s electric: ${pa(ev.evRate)}, ${ev.rateDiff.toFixed(2)}% lower`;
  return jsx("span", { className: `al-ev-saving is-${ev.mode}`, children: text });
}

export function AnikaRecommendations({ state, verifiedOffers = state.confirmedLenderOffers ?? [] }) {
  const key = JSON.stringify({ facts: recommendationFacts(state), extras: pricingExtras(state) });
  const [review, setReview] = useState(null);
  const [frequency, setFrequency] = useState("monthly");
  const currentFacts = JSON.parse(key).facts;
  const asOf = new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Brisbane",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const compared = compareVerifiedCustomerOffers(verifiedOffers,currentFacts,state.financeStructure??"consumer_loan",asOf);
  useEffect(() => {
    const timer = setTimeout(() => {
      try { const { facts, extras } = JSON.parse(key); setReview({ key, ...liveReview(facts, new Date(), extras) }); }
      catch { setReview({ key, error: true }); }
    }, 120);
    return () => clearTimeout(timer);
  }, [key]);
  if (review?.key !== key) return null;
  if (review.error) return jsx("p", { className: "al-more", role: "status", children: "The preliminary policy check is unavailable right now." });
  if (!review.rows.length) return null;
  return jsxs("section", { className: "al-metrics", "aria-label": "Preliminary lender policy checks", children: [
    jsx("h4", { children: "Lender rates and repayments" }),
    review.summary && jsx("p", { className: "al-agent-summary", children: review.summary }),
    jsxs("label", {className:"anika-repayment-frequency",children:["Show repayments ",jsx("select",{value:frequency,onChange:event=>setFrequency(event.target.value),children:[jsx("option",{value:"monthly",children:"Monthly"}),jsx("option",{value:"fortnightly",children:"Fortnightly equivalent"}),jsx("option",{value:"weekly",children:"Weekly equivalent"})]})]}),
    review.summary
      ? jsx("p", { className: "al-agent-note", children: "Ranked on cost including fees, how likely approval is, and how firm each rate is. The commission we’d receive isn’t part of the ranking. Rates are estimates until the lender confirms them, and the outlook is a guide, not an approval chance." })
      : jsx("p", {children:"Anika compares cost and policy fit as you enter your details. A single rate estimate needs a matched profile or lender quote. Fees and approval probability must be verified before recommending an offer."}),
    !review.summary && jsx("p", { children: "Anika checks your application against the lender catalog. Draft policies and incomplete information require assessor confirmation." }),
    jsxs("details", {children:[
      jsx("summary",{children:"View lender panel · "+Object.keys(lenderLogos).length+" lenders"}),
      jsx("div",{className:"anika-logo-panel",children:Object.values(lenderLogos).map(logo=>jsxs("div",{children:[
        jsx("img",{src:logo.url,alt:logo.name,loading:"lazy",width:110,height:48}),jsx("small",{children:logo.name})
      ]},logo.id))})
    ]}),
    jsx(VerifiedCustomerOffers,{comparison:compared}),
    jsx("ul", { className: "al-recommendation-list", children: review.rows.map(row => row.agent ? jsx(AgentLender, { row, frequency }, row.id) :
      jsxs("li", { children: [
        lenderLogo(row) && jsx("img", {src:lenderLogo(row).url,alt:row.lender,width:96,height:40,loading:"lazy",style:{objectFit:"contain",background:"#fff",borderRadius:"6px",padding:"5px"}}),
        jsx("strong", { children: `${row.lender} · ${row.product}` }),
        jsx("small", { children: row.state === "policy_fit" ? "Preliminary fit · assessor confirmation needed"
          : row.state === "outside_policy" ? "Outside the extracted criteria"
          : row.state === "future_policy" ? "Policy update available from "+row.availableFrom
          : row.state === "needs_information" ? "More information needed"
          : "Assessor review needed" }),
        jsx(RepaymentEstimate,{estimate:row.repayment,frequency}),
        row.feeNote && jsx("small",{children:row.feeNote}),
        row.requirements && jsx("small",{children:row.requirements.join(" · ")}),
        row.balloonReview && jsx("small", { children: "Firstmac needs to review the requested balloon payment against its target market." }),
        row.missing.length > 0 && jsx("small", { children: `To refine this check, add ${row.missing.join(", ")}.` }),
      ] }, row.id),
    ) }),
  ] });
}

const dollars = new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",minimumFractionDigits:2,maximumFractionDigits:2});
const wholeDollars = new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",maximumFractionDigits:0});
const PER = { monthly: [12, "month"], fortnightly: [26, "fortnight"], weekly: [52, "week"] };

// One lender in Anika Live, with the agent's current metrics.
function AgentLender({ row, frequency }) {
  const a = row.agent;
  const logo = lenderLogo(row);
  const declined = a.status === "decline";
  const [count, unit] = PER[frequency] ?? PER.monthly;
  const metrics = declined ? [] : [
    ["Estimated rate", a.rate == null ? "By quote" : a.rate.toFixed(2) + "% p.a.",
      a.method === "risk_position_in_published_range" && a.interval && a.interval[1] - a.interval[0] >= 0.01 ? a.interval[0].toFixed(2) + "–" + a.interval[1].toFixed(2) + "%" : null],
    ["Including fees", a.comparisonRate == null ? "—" : a.comparisonRate.toFixed(2) + "% p.a.", null],
    ["Repayment", a.monthlyRepayment == null ? "—" : wholeDollars.format(a.monthlyRepayment * 12 / count) + " / " + unit, frequency === "monthly" ? null : "equivalent"],
    ["Approval outlook", a.outlook ? a.outlook.label + " · " + a.outlook.score + "/100" : "—", a.approvalProbability == null ? null : Math.round(a.approvalProbability * 100) + "% approval"],
  ];
  return jsxs("li", { className: "al-agent-lender" + (a.pick ? " is-pick" : "") + (declined ? " is-declined" : ""), "data-status": a.status, children: [
    jsxs("div", { className: "al-agent-head", children: [
      logo && jsx("img", { src: logo.url, alt: row.lender, width: 96, height: 40, loading: "lazy" }),
      jsxs("div", { children: [
        a.pick && jsx("span", { className: "al-agent-pick", children: "Anika’s top pick" }),
        jsx("strong", { children: row.lender + " · " + row.product }),
        jsx("span", { className: "al-agent-status", children: a.statusLabel }),
      ] }),
    ] }),
    metrics.length > 0 && jsx("dl", { className: "al-agent-metrics", children: metrics.map(([label, value, note]) => jsxs("div", { children: [
      jsx("dt", { children: label }), jsx("dd", { children: value }), note && jsx("small", { children: note }),
    ] }, label)) }),
    !declined && jsx("small", { className: "al-agent-basis", children: a.rateBasis + (a.totalCost != null ? " · total cost " + wholeDollars.format(a.totalCost) : "") }),
    row.balloonReview && jsx("small", { children: "Firstmac needs to review the requested balloon payment against its target market." }),
    a.questions.length > 0 && jsxs("div", { className: "al-agent-firm", children: [
      jsx("small", { children: "To firm up this result" }),
      jsx("ul", { children: a.questions.map(text => jsx("li", { children: text }, text)) }),
    ] }),
  ] });
}
const percentage = value=>value.toFixed(2)+"%";
function RepaymentEstimate({estimate,frequency}) {
  if(!estimate || estimate.status!=="profile_estimate") return jsx("small",{children:estimate?.status==="enter_amount_term"?"Enter an amount and term to estimate repayments.":"Single rate and full-cost repayment pending profile assessment or lender quote. Approval probability awaiting calibrated outcome data."});
  const count={monthly:12,fortnightly:26,weekly:52}[frequency];
  const unit={monthly:"month",fortnightly:"fortnight",weekly:"week"}[frequency];
  const range=(low,high,formatter)=>Math.abs(low-high)<0.000001?formatter(low):formatter(low)+" – "+formatter(high);
  return jsxs("div",{className:"anika-live-repayment",children:[
    jsx("small",{children:estimate.status==="profile_estimate"?"Indicative profile estimate":"Base chart illustration · profile pending"}),
    jsx("strong",{children:range(estimate.monthlyLow*12/count,estimate.monthlyHigh*12/count,value=>dollars.format(value))+" / "+unit}),
    jsx("span",{children:range(estimate.rateLow,estimate.rateHigh,percentage)+" p.a."}),
    jsx("small",{children:dollars.format(estimate.amount)+" over "+estimate.months+" months · "+(estimate.balloon>0?dollars.format(estimate.balloon)+" final balloon":estimate.assumedNoBalloon?"assumes no balloon":"no balloon")}),
    jsx("small",{children:"Monthly reducing-balance illustration. Fees and unconfirmed profile loadings excluded. Reference policy dated "+estimate.referenceDate+". Assessor and current lender quote confirmation required."})
  ]});
}

export function compareVerifiedCustomerOffers(offers, customer, financeStructure, asOf) {
  return rankCustomerOffers(offers, {amount:customer["application.loan_amount"],months:customer["application.term_months"],balloon:customer["application.loan_amount"]*(customer["application.balloon_pct"]??0)/100,financeStructure}, asOf);
}

function VerifiedCustomerOffers({comparison}) {
  if(!comparison.eligible.length)return jsx("p",{className:"anika-offer-status",children:"Lowest-cost offer pending. Anika needs comparable current pricing, itemised fees, affordability and policy confirmation to rank your offers."});
  return jsxs("div",{className:"anika-verified-offers",children:[
    jsx("h4",{children:"Your lowest-cost verified options"}),
    jsx("p",{children:comparison.rankingBasis+". Compared within your lender panel."}),
    ...comparison.shortlist.map(offer=>jsxs("article",{className:"anika-live-repayment",children:[
      jsx("strong",{children:offer.lenderName??offer.lenderId}),
      jsx("p",{children:offer.badges.join(" · ")}),
      jsx("strong",{children:dollars.format(offer.monthlyOutflow)+" / month including recurring fees"}),
      jsx("span",{children:percentage(offer.rate)+" p.a. interest"}),
      jsx("small",{children:offer.comparisonRate==null?"Published comparison rate awaiting lender confirmation":percentage(offer.comparisonRate)+" p.a. lender comparison rate · "+JSON.stringify(offer.comparisonRateReference)}),
      jsx("small",{children:percentage(offer.scenarioCostRate)+" annualised scenario cost rate, including entered fees"}),
      jsx("small",{children:"Total paid "+dollars.format(offer.totalPaid)+" · borrowing cost "+dollars.format(offer.borrowingCost)}),
      jsx("small",{children:"Upfront fees "+dollars.format(offer.upfrontFees)+" · financed fees "+dollars.format(offer.financedFees)+" · monthly fees "+dollars.format(offer.monthlyFees)}),
      jsx("ul",{children:offer.fees.map((fee,index)=>jsx("li",{children:fee.name+": "+dollars.format(fee.amount)+" ("+fee.timing+")"},index))}),
      jsx("small",{children:offer.approvalValue==null?"Approval probability awaiting calibrated outcome data":Math.round(offer.approvalValue*100)+"% estimated approval probability · "+offer.approvalProbability.modelVersion}),
      comparison.recommended===offer&&jsx("strong",{children:"Lowest-cost option meeting the configured approval threshold"})
    ]},offer.lenderId+"-"+offer.productId))
  ]});
}
