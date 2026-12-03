// Anika lender matching agent (anika-agent-1.0).
//
// Sits on top of match() and the engine core. match() stays the policy source of truth; the agent adds what a
// broker does next with its output:
//   1. Decisioning   every lender product gets a decision (approve in principle, conditional, refer, decline,
//                    needs information). Missing facts are probed: a fact only blocks a lender when a plausible
//                    value of it changes that lender's outcome. Facts that cannot change the outcome become
//                    conditions to verify, not blockers.
//   2. Outlook       an approval outlook index 0-100 per lender. It is an uncalibrated index until recorded
//                    lender outcomes calibrate it (outcomes.mjs); only then is approvalProbability a number.
//   3. Pricing       an indicative rate for every lender that publishes pricing: the lender's own grid, the
//                    rate model's position inside a published range, or a headline rate plus the peer spread.
//                    Broker settings (fee, brokerage, discount) and each lender's limits apply; fees enter the
//                    scenario comparison rate and total cost. Confirmed lender quotes replace estimates.
//   4. Ranking       customer first: scenario cost, approval outlook and pricing certainty. Commission and
//                    broker revenue never enter the ranking.
//   5. Next actions  the questions and checks that unlock the most lenders, and loan-structure changes
//                    (deposit, term, balloon, documentation level) that move lenders into policy.
// Everything is deterministic and replayable (catalog fingerprint, agent version, calibration version).

import { lenderLogos } from '../../LenderLogoRegistry.js';
import { match } from './match.mjs';
import { priceBrokerScenario } from './broker-pricing.mjs';
import { approvalFromCalibration, rateOffset } from './outcomes.mjs';
import { scoreForLender, equifaxBand } from './credit-bureau.mjs';
import { buildCurve, scorePosition, blendRate, SCORE_CURVE_VERSION } from './lender-score-curve.mjs';
import { assessRisk, marketRate, lenderRate, explainRate, comparisonRates, PRICING_MODEL_VERSION, PARAMS as PRICING_PARAMS } from './risk-pricing.mjs';
import { lenderRisk, policyLines } from './lender-policy-pricing.mjs';
import jsonLogic from '../logic.mjs';
import { evaluate } from '../tools/engine_core.mjs';
import catalog from '../catalog.mjs';

export const AGENT_VERSION = 'anika-agent-1.0';
const { policies, taxonomy, facts: FACTS, model, enums } = catalog;
const LEAVES = Object.fromEntries(taxonomy.categories.flatMap((c) => c.products.map((p) => [p.id, { ...p, regime: c.credit_regime, category: c.id }])));
const known = (v) => v !== undefined && v !== null;
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const aud = (x) => (Number.isFinite(x) ? '$' + Math.round(x).toLocaleString('en-AU') : '—');

// Unified Loans' default broker settings (reference-engine/schema/broker-remuneration.json). The caller can pass
// its own (the console's pricing controls); each lender's caps and loadings always apply on top.
export const DEFAULT_BROKER_SETTINGS = {
  consumer: { origination_fee: { mode: 'lender_max', amount: 990 }, max_fee_pct_of_loan: 10, rate_discount_pct: 0, allow_rate_linked_brokerage: false },
  commercial: { brokerage_pct: 5, max_brokerage_pct: 8, origination_fee: { mode: 'fixed', amount: 0 }, rate_margin_pct: 1.5,
    assumed_loading_when_unknown: { included_pct: 4, rate_per_pct: 0.5, max_pct: 8 } },
  guardrails: { consumer_max_rate_discount_pct: 2, rank_on: 'customer_cost' },
  lender_overrides: {},
};

const PREFERENCES = {
  balanced: { cost: 0.45, approval: 0.4, certainty: 0.15 },
  lowest_cost: { cost: 0.65, approval: 0.25, certainty: 0.1 },
  approval_certainty: { cost: 0.25, approval: 0.6, certainty: 0.15 },
  lowest_repayment: { cost: 0.6, approval: 0.3, certainty: 0.1, metric: 'monthly' },
};
const CERTAINTY = { confirmed_offer: 1, lender_rate_grid: 0.9, risk_position_in_published_range: 0.7, headline_plus_peer_spread: 0.5, quote_required: 0.3 };
const OUTCOME_RANK = { fit: 0, fit_pending: 1, refer: 2, outside_policy: 3, missing: 4 };

// ---------- facts: plain-English questions and plausible probe values ----------
const PROMPTS = {
  'employment.type': 'What is the applicant\'s employment type?', 'employment.months_in_role': 'How long has the applicant been in their current job?',
  'employment.on_probation': 'Is the applicant on probation?', 'employment.abn_months': 'How long has the self-employed applicant held their ABN?',
  'income.gross_annual': 'What is the applicant\'s gross annual income?', 'income.net_monthly': 'What is the applicant\'s take-home pay each month?',
  'income.centrelink_share_pct': 'How much of the applicant\'s income comes from Centrelink?', 'expenses.declared_monthly': 'What are the applicant\'s monthly living expenses?',
  'applicant.age': 'How old is the applicant?', 'applicant.residency_status': 'What is the applicant\'s residency status?',
  'applicant.living_situation': 'Does the applicant own, rent, or board?', 'applicant.is_property_owner': 'Does the applicant own property?',
  'applicant.licence_type': 'What type of driver licence does the applicant hold?', 'applicant.visa_subclass': 'What visa subclass does the applicant hold?',
  'applicant.months_at_address': 'How long has the applicant lived at their current address?',
  'asset.type': 'What type of asset is being financed?', 'asset.gvm_tonnes': 'What is the vehicle\'s gross vehicle mass (GVM)?',
  'asset.build_year': 'What year was the asset built?', 'asset.condition': 'Is the asset new, demo or used?', 'asset.value': 'What is the asset worth?',
  'asset.odometer_km': 'What is the odometer reading?', 'asset.is_green': 'Is the asset electric or low-emission?', 'asset.powertrain': 'Is the vehicle fully electric, a plug-in hybrid, a hybrid, or petrol or diesel?', 'asset.is_battery_electric': 'Is the vehicle fully battery-electric?',
  'application.sale_type': 'Is this a dealer sale, private sale or refinance?', 'application.balloon_pct': 'Does the customer want a balloon payment, and how big?',
  'application.deposit_amount': 'How much deposit or trade-in equity is going in?', 'application.applicant_count': 'Is this a single or joint application?',
  'business.doc_level': 'Which documentation level can the business provide (low, easy, full doc)?', 'business.abn_months': 'How long has the ABN been registered?',
  'business.gst_months': 'How long has the business been registered for GST?', 'business.entity_type': 'What type of entity is borrowing (sole trader, company, trust, partnership)?',
  'business.property_backed': 'Does a director or guarantor own property?', 'business.annual_turnover': 'What is the business\'s annual turnover?',
  'business.ato_debt': 'Does the business owe money to the ATO?', 'business.ato_payment_arrangement': 'Is any ATO debt on a payment arrangement?',
  'business.director_count': 'How many directors are there?', 'business.director_min_score': 'What is the lowest director credit score?',
  'business.additional_director_min_score': 'What is the lowest credit score among the other directors?', 'business.industry': 'What industry is the business in?',
  'business.has_asset_finance_reference': 'Has the business had asset finance before (a comparable credit reference)?',
  'credit.is_thin_file': 'Does the credit file have a thin history (few accounts or under two years of history)?',
  'credit.judgement_count': 'Are there any court judgments on the credit file?', 'credit.part_ix': 'Has the applicant ever been in a Part IX debt agreement?',
  'credit.bankruptcy_ever': 'Has the applicant ever been bankrupt?', 'credit.years_since_bankruptcy': 'How many years since the bankruptcy was discharged?',
  'credit.financial_default_count': 'How many defaults with financial creditors are on the credit file?',
  'credit.unpaid_financial_default_total': 'What is the total of unpaid financial defaults?', 'credit.unpaid_default_total': 'What is the total of unpaid defaults?',
  'credit.equifax_comprehensive': 'What is the applicant\'s Equifax comprehensive score?', 'credit.equifax_one_score': 'What is the applicant\'s Equifax One score?',
  'credit.enquiries_6m': 'How many credit enquiries in the last six months?', 'credit.max_rhi_12m': 'What is the worst repayment history (months late) in the last 12 months?',
  'servicing.commitments_to_net_monthly_pct': 'What share of take-home pay goes to existing repayments (enter liabilities and income)?',
};
const SOURCE_ACTION = {
  bureau: 'Run the credit check (Equifax comprehensive) to confirm',
  bank: 'Connect bank statements to confirm', open_banking: 'Connect bank statements to confirm',
  vehicle_data: 'Look up the vehicle (rego or VIN) to confirm', engine: 'Enter income, expenses and liabilities so Anika can calculate',
  abr: 'Look up the ABN on the Australian Business Register to confirm', accounting: 'Connect the accounting file to confirm',
};

function probeValues(key) {
  const def = FACTS[key];
  if (!def) return null;
  const opts = def.enum ?? enums?.[def.enum_ref]?.enum;
  if (Array.isArray(opts)) return opts.slice(0, 10);
  if (def.type === 'boolean') return [false, true];
  if (!['number', 'integer'].includes(def.type)) return null;
  let v;
  if (/score/.test(key)) v = [300, 450, 550, 650, 750, 850];
  else if (/rhi/.test(key)) v = [0, 1, 2, 3, 6];
  else if (/count|enquiries/.test(key)) v = [0, 1, 3, 6];
  else if (/months/.test(key)) v = [0, 6, 12, 24, 36, 60, 120];
  else if (/years/.test(key)) v = [0, 1, 2, 5, 10];
  else if (/pct/.test(key)) v = [0, 10, 30, 50, 80, 100];
  else if (/tonnes/.test(key)) v = [3, 4.5, 6, 8, 12, 25];
  else if (/\.age$|age_years/.test(key)) v = [18, 25, 45, 65, 75];
  else if (/build_year/.test(key)) v = [2026, 2022, 2018, 2014, 2008, 2000];
  else if (/km/.test(key)) v = [5000, 60000, 150000, 250000, 400000];
  else if (def.unit === 'AUD' || /amount|total|income|turnover|value|price|debt|expense|monthly|annual/.test(key)) v = [0, 1000, 10000, 50000, 150000, 500000];
  else v = [0, 1, 5, 20, 100];
  return def.type === 'integer' ? [...new Set(v.map(Math.round))] : v;
}

function cleanCustomer(customer) {
  const flat = {}, notes = [];
  for (const [k, v] of Object.entries(customer ?? {})) {
    if (k === '$comment' || v === null || v === undefined) continue;
    if (k.startsWith('lender.')) { notes.push(`Ignored ${k}: lender-specific facts go under lenderFacts, keyed by lender ID`); continue; }
    flat[k] = v;
  }
  const leaf = LEAVES[flat['application.product']];
  if (known(flat['credit.file_age_months']) && !known(flat['credit.is_thin_file']) && Object.hasOwn(FACTS, 'credit.is_thin_file')) {
    flat['credit.is_thin_file'] = flat['credit.file_age_months'] < 24;
    notes.push(`Thin credit file taken as ${flat['credit.is_thin_file'] ? 'yes' : 'no'} from a ${flat['credit.file_age_months']}-month file age (confirm the account count on the bureau report)`);
  }
  if (leaf && !known(flat['application.balloon_pct']) && Object.hasOwn(FACTS, 'application.balloon_pct')) {
    flat['application.balloon_pct'] = 0;
    notes.push('Assumed no balloon payment (none entered)');
  }
  return { flat, notes };
}


// Logo for a lender, by exact lender id only (never by name), so a row can't show another lender's brand.
// url is relative to customer-journey/; null when the registry has no logo (show a lettered badge).
const logoFor = (lenderId) => { const l = lenderLogos[lenderId]; return l ? { url: l.url.replace(/^\//, ''), name: l.name } : null; };
const keyOf = (row) => row.lenderId + '|' + row.productId;
function outcomeOf(row) {
  if (!row) return 'missing';
  if (row.state === 'policy_fit') return 'fit';
  if (row.state === 'needs_information') return row.policyChecks.conflicts.length ? 'outside_policy' : row.policyChecks.referrals.length ? 'refer' : 'fit_pending';
  if (row.state === 'refer') return 'refer';
  return 'outside_policy';
}
function safeMatch(args) {
  try { return match(args); } catch (e) { return null; }
}

// ---------- 1. decision sensitivity: which missing facts can change which lender's outcome ----------
function probeMissing(base, args, { maxFacts = 40 } = {}) {
  const rows = new Map(base.matches.map((r) => [keyOf(r), r]));
  // Facts most lenders are waiting on come first, so a cap (maxFacts) keeps the ones that matter most.
  const counts = new Map();
  for (const f of base.matches.flatMap((r) => r.missingFacts)) if (!f.startsWith('lender.')) counts.set(f, (counts.get(f) ?? 0) + 1);
  const missing = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b)).slice(0, maxFacts);
  const effect = {}; // fact -> rowKey -> { outcomes: Set, worst: {value, outcome}, best: {value, outcome} }
  let calls = 0;
  for (const fact of missing) {
    const values = probeValues(fact);
    if (!values) continue;
    for (const value of values) {
      const res = safeMatch({ ...args, customer: { ...args.customer, [fact]: value } });
      calls++;
      if (!res) continue;
      for (const row of res.matches) {
        const k = keyOf(row);
        if (!rows.get(k)?.missingFacts.includes(fact)) continue;
        const o = outcomeOf(row);
        const e = ((effect[fact] ??= {})[k] ??= { outcomes: new Set(), byValue: [] });
        e.outcomes.add(o); e.byValue.push({ value, outcome: o });
      }
    }
  }
  const perRow = {};
  for (const [fact, byRow] of Object.entries(effect)) {
    for (const [k, e] of Object.entries(byRow)) {
      const blocking = e.outcomes.size > 1;
      const declinesOn = e.byValue.filter((x) => x.outcome === 'outside_policy').map((x) => x.value);
      (perRow[k] ??= []).push({ fact, blocking, declinesOn, okOn: e.byValue.filter((x) => x.outcome === 'fit' || x.outcome === 'fit_pending').map((x) => x.value) });
    }
  }
  return { perRow, calls, probed: Object.keys(effect).length };
}

// ---------- 2. pricing from the engine for every routed product ----------
function enginePricing(customer, lenderFacts, leaf, asOf, settings) {
  const out = {};
  const now = new Date(asOf + 'T12:00:00Z');
  for (const doc of policies) {
    if (!doc.products.some((p) => p.offers?.includes(leaf.id))) continue;
    const input = { ...customer, ...(lenderFacts[doc.lender.lender_id] ?? {}) };
    let ev;
    try {
      ev = evaluate({ flat: input, leaf, leaves: LEAVES, policies: [doc], model, jsonLogic, now, pendingOnMissing: true, remuneration: settings });
    } catch (e) { continue; }
    for (const r of ev.results) out[doc.lender.lender_id + '|' + r.productId] = { pred: r.predIfAccepted, rem: r.rem, product: doc.products[r.productIndex], risk: ev.risk,
      tier: r.tier, tierLabel: r.tierLabel, tierRule: r.tierRule, tierSegment: r.tierSegment, cell: r.cell, adj: r.adj, refer: r.refer, knock: r.knock, flat: ev.flat, facts: ev.facts,
      policyDate: doc.version?.effective_from ?? null, asOf };
  }
  return out;
}

const curveCache = new Map();
const curveFor = (product, policyDate, f = {}) => {
  const loan = { term: f['application.term_months'] ?? null, condition: f['asset.condition'] ?? null };
  const k = `${product?.product_id}|${policyDate}|${loan.term}|${loan.condition}`;
  if (!curveCache.has(k)) { if (curveCache.size > 500) curveCache.clear(); curveCache.set(k, buildCurve(product, { policyDate, loan })); }
  return curveCache.get(k);
};

function priceRow(row, eng, ctx) {
  const { structure, regime, calibration, confirmed } = ctx;
  if (confirmed?.price) {
    const p = confirmed.price;
    return { method: 'confirmed_offer', certainty: CERTAINTY.confirmed_offer, rate: round(p.rate), interval: [round(p.rate), round(p.rate)],
      comparisonRate: round(p.scenarioComparisonRate), monthlyRepayment: round(p.monthlyOutflow, 0), totalCost: round(p.borrowingCost, 0),
      fees: p.feeBreakdown, reference: confirmed.offerReference, assumptions: [] };
  }
  const pred = eng?.pred;
  if (!pred || !Number.isFinite(pred.rate)) {
    return { method: 'quote_required', certainty: CERTAINTY.quote_required, rate: null, interval: null, comparisonRate: null,
      monthlyRepayment: null, totalCost: null, fees: [], assumptions: ['No published pricing for this profile: request a lender quote'] };
  }
  const method = pred.mode === 'grid' ? 'lender_rate_grid' : pred.mode === 'range' ? 'risk_position_in_published_range' : 'headline_plus_peer_spread';
  const assumptions = [];
  let rate = pred.rate, low = pred.low, high = pred.high;
  // anika-pricing-2.0: place the customer in this lender's published range from the full risk model
  // (credit, history, servicing, employment, income, living situation, assets and debts, age and residency,
  // location, loan structure, bank conduct). An exact grid cell stays the lender's own price.
  // anika-pricing-2.1: the same risk as this lender's policy sees it (its grade, grid, limits, referrals, loadings).
  let rateFactors = null, riskPlaced = false, lenderPolicy = null, creditScore = null;
  const m = ctx.pricingModel;
  if (m) {
    const lr = lenderRisk(m.risk, eng, { ...m.facts, ...(eng.flat ?? {}) });
    const pd = (R) => 1 / (1 + Math.exp(-(PRICING_PARAMS.pd.alpha + PRICING_PARAMS.pd.beta * R)));
    const lrisk = { ...m.risk, R: lr.R, expectedLoss: pd(lr.R) * m.risk.lgd };
    let policyEffectPct = null;
    if (Number.isFinite(pred.lo) && !pred.simple && pred.mode !== 'grid') {
      const range = { lo: pred.lo, hi: pred.hi, mode: pred.mode, segment: lr.segment, load: pred.load ?? 0 };
      const placed = lenderRate(lrisk, marketRate(lrisk, m.facts), range);
      if (placed) {
        rate = placed.rate; low = placed.low; high = placed.high; riskPlaced = true;
        // score-curve-1.0: the score this lender reads (its own bureau, or a conversion) on this lender's score-to-rate curve
        const allFacts = { ...m.facts, ...(eng.flat ?? {}) };
        const sc = scoreForLender(eng.product, allFacts, { asOf: eng.asOf, policyDate: eng.policyDate, business: regime === 'commercial' });
        const curve = curveFor(eng.product, eng.policyDate, allFacts);
        const pos = scorePosition(curve, sc, { tierId: eng.tier });
        const blended = blendRate(range, placed, pos, { exact: sc?.exact, kind: curve.kind, namedBureau: curve.namedBureau !== false });
        if (blended) { rate = blended.rate; low = blended.low; high = blended.high; }
        if (sc || curve.kind !== 'none') creditScore = { version: SCORE_CURVE_VERSION, lenderScale: curve.kind === 'none' ? sc?.scale ?? null : curve.scale, score: sc?.value ?? null, equifaxEquivalent: sc?.common ?? null,
          equifaxBand: sc ? equifaxBand(sc.common) : null, sigma: sc?.sigma ?? null, convertedFrom: sc?.from ?? null, curve: curve.kind, weight: blended?.weight ?? curve.weight,
          band: pos?.band ?? null, position: pos?.u ?? null, method: pos?.method ?? null, effectPct: blended?.effect ?? 0 };
        const general = lenderRate(m.risk, m.market, range);
        policyEffectPct = round(placed.rate - general.rate);
        rateFactors = explainRate(lrisk, m.facts, range).filter((x) => x.known && Math.abs(x.ratePct) >= 0.05)
          .map((x) => ({ id: x.id, label: x.label, ratePct: x.ratePct, detail: x.detail }));
        if (creditScore && Math.abs(creditScore.effectPct) >= 0.05) rateFactors.unshift({ id: 'lender_score', label: `Credit score as ${row.lender} reads it`, ratePct: creditScore.effectPct,
          detail: `${creditScore.convertedFrom ? `${creditScore.convertedFrom} → ` : ''}${curveLabel(creditScore)} ${creditScore.score}${creditScore.band ? ` (${creditScore.band})` : ''}` });
        if (Math.abs(policyEffectPct) >= 0.05) rateFactors.unshift({ id: 'lender_policy', label: `${row.lender} policy fit`, ratePct: policyEffectPct,
          detail: lr.headroom.binding.length ? `close to ${lr.headroom.binding.length} of its limits` : lr.referrals ? `${lr.referrals} referral${lr.referrals > 1 ? 's' : ''}` : 'comfortably inside its limits' });
      }
    }
    const loadingPct = round(lr.loadings.reduce((s, l) => s + (l.ratePct ?? 0), 0));
    if (rateFactors && Math.abs(loadingPct) >= 0.05) rateFactors.unshift({ id: 'lender_loadings', label: `${row.lender} loadings and discounts`, ratePct: loadingPct,
      detail: lr.loadings.map((l) => l.text).join('; ') });
    lenderPolicy = { riskIndex: lr.R, generalRiskIndex: m.risk.R, shift: lr.shift, segment: lr.segment, appetite: lr.appetite, grade: lr.grade,
      likelyTier: lr.likelyTier, grid: lr.grid, loadings: lr.loadings, loadingPct, referrals: lr.referrals, policyEffectPct,
      headroom: { edge: lr.headroom.edge, tested: lr.headroom.tested, binding: lr.headroom.binding }, lines: policyLines(lr, row.lender) };
  }
  const off = rateOffset(calibration, row.lenderId);
  if (off && Math.abs(off.offset) > 0.005) {
    rate += off.offset; low += off.offset; high += off.offset;
    assumptions.push(`Adjusted ${off.offset > 0 ? '+' : ''}${round(off.offset)}% p.a. for this lender's recorded quotes (${off.n})`);
  }
  if (creditScore?.convertedFrom) assumptions.push(`${row.lender} reads ${curveLabel(creditScore)}: estimated ${creditScore.score} from ${creditScore.convertedFrom} (±${creditScore.sigma} points)`);
  if (creditScore && creditScore.weight && creditScore.curve !== 'bands') assumptions.push(`${row.lender} grades by internal scorecard: grade position from ${creditScore.curve === 'anchors' ? "the lender's average scores" : 'panel score curves'} (${SCORE_CURVE_VERSION})`);
  if (riskPlaced) assumptions.push(`Placed by ${PRICING_MODEL_VERSION}: market risk grade ${m.risk.grade} (index ${m.risk.R}), ${lenderPolicy.riskIndex} against ${row.lender}'s policy (${lenderPolicy.headroom.tested} limits tested, ${lenderPolicy.referrals} referrals), inside the lender's ${pred.mode === 'headline' ? 'advertised' : 'published'} ${lenderPolicy.grade ? lenderPolicy.grade.label + ' ' : ''}range`);
  if (lenderPolicy?.grid) assumptions.push(`${row.lender}'s own rate grid sets the rate (${lenderPolicy.grid.label ?? 'matched cell'})`);
  else if (method === 'risk_position_in_published_range') assumptions.push(`Placed ${Math.round((pred.u ?? 0.5) * 100)}% of the way up the lender's published range for this applicant's risk`);
  if (method === 'headline_plus_peer_spread') assumptions.push('Lender publishes a starting rate only: spread above it taken from peer lenders');
  const fees = [];
  const brokerFee = eng.rem?.fee ?? 0;
  const lenderUpfront = Math.max(0, (pred.fees?.upfront ?? 0) - (pred.fees?.broker ?? 0));
  if (lenderUpfront) fees.push({ name: 'Lender establishment and fees', amount: round(lenderUpfront, 0), timing: 'financed' });
  if (pred.fees?.monthly) fees.push({ name: 'Monthly account fee', amount: round(pred.fees.monthly), timing: 'monthly' });
  if (!pred.fees?.known) assumptions.push('Lender fees not published: market median fees used');
  if (eng.rem?.notes?.length) assumptions.push(...eng.rem.notes);
  let scen = null;
  try {
    scen = priceBrokerScenario({ regime, amount: structure.amount, rate: Math.max(0, rate), months: structure.months, balloon: structure.balloon ?? 0,
      fees, maxOrigination: brokerFee, financeOrigination: true }, { origination: brokerFee });
  } catch (e) { assumptions.push('Scenario cost could not be calculated for this structure'); }
  // Electric and green vehicles (green-vehicle-1.0): this lender's own green definition and what it did to the price.
  const gv = eng?.product?.green_vehicle;
  const pt = ctx.powertrain;
  const greenVehicle = gv ? {
    category: gv.category, eligiblePowertrains: gv.eligible_powertrains, conditions: gv.conditions ?? [], toConfirm: gv.to_confirm ?? null,
    eligible: pt ? gv.eligible_powertrains.includes(pt) : null,
    applied: (eng.adj ?? []).filter((a) => (gv.rule_ids ?? []).includes(a.rule_id)).map((a) => ({ ruleId: a.rule_id, ratePct: a.value, text: a.text })),
    greenCell: lenderPolicy?.grid?.label && /green|electric/i.test(lenderPolicy.grid.label) ? lenderPolicy.grid : null,
    pricing: gv.pricing,
  } : null;
  const comps = comparisonRates({ rate: Math.max(0, rate), upfrontFees: lenderUpfront + brokerFee, monthlyFee: pred.fees?.monthly ?? 0,
    amount: structure.amount, months: structure.months, balloonPct: structure.amount ? 100 * (structure.balloon ?? 0) / structure.amount : 0 });
  return { method, certainty: CERTAINTY[method], rate: round(rate), interval: [round(low), round(high)],
    comparisonRate: round(scen?.scenarioComparisonRate), comparisonRates: comps, rateFactors, lenderPolicy, creditScore, greenVehicle, pricingModel: riskPlaced ? 'anika-pricing-2.1' : lenderPolicy?.grid ? 'lender-grid' : 'rate-model-1.0', monthlyRepayment: round(scen?.monthlyOutflow, 0), totalCost: round(scen?.borrowingCost, 0),
    fees: scen?.feeBreakdown ?? fees, brokerFee: round(brokerFee, 0), rateAdjustments: eng.rem?.rateDelta ? round(eng.rem.rateDelta) : 0,
    modelApprovalSignal: Number.isFinite(pred.prob) ? round(pred.prob, 3) : null, assumptions };
}

const SCALE_WORDS = { equifax_comprehensive: 'Equifax score', equifax_one_score: 'Equifax One Score', equifax_consumer_only: 'Equifax consumer-only score',
  equifax_director: "director's Equifax score", experian_legacy: 'Experian score', experian_2026: 'Experian score', illion: 'illion score' };
function curveLabel(cs) { return SCALE_WORDS[cs.lenderScale] ?? 'credit score'; }

// ---------- 3. outlook index ----------
function outlookFor(row, o, blockers, flat, structure) {
  const why = [];
  let s = { fit: 82, fit_pending: 72, refer: 48, outside_policy: 4, missing: 0 }[o];
  if (o === 'outside_policy') return { score: 4, band: 'outside_policy', drivers: ['A policy rule excludes this application'] };
  const sig = row.pricingDetail?.modelApprovalSignal;
  if (Number.isFinite(sig)) { const d = 20 * (sig - 0.6); s += d; if (Math.abs(d) >= 2) why.push(`Rate model risk position ${d > 0 ? 'inside' : 'near the edge of'} the lender's window (${d > 0 ? '+' : ''}${Math.round(d)})`); }
  const heads = row.scoreRequirements.filter((r) => r.status === 'meets_minimum' || r.status === 'below_minimum').map((r) => r.value - r.minimum);
  if (heads.length) { const h = Math.min(...heads); const d = clamp(h / 200, -1, 1) * 8; s += d; why.push(`Credit score ${h >= 0 ? h + ' points above' : -h + ' points below'} the lender minimum (${d >= 0 ? '+' : ''}${Math.round(d)})`); }
  if (blockers.length) { const d = -Math.min(18, 6 * blockers.length); s += d; why.push(`${blockers.length} unanswered fact${blockers.length > 1 ? 's' : ''} can change this lender's decision (${d})`); }
  const refs = row.policyChecks.referrals.length;
  if (refs > 1) { const d = -Math.min(14, 7 * (refs - 1)); s += d; why.push(`${refs} referral points (${d})`); }
  const svc = flat['servicing.commitments_to_net_monthly_pct'];
  if (svc > 40) { const d = -Math.min(12, (svc - 40) / 2); s += d; why.push(`Commitments use ${svc}% of net income (${Math.round(d)})`); }
  if (flat['bank.dishonours_90d'] > 0) { s -= 5; why.push('Recent dishonours on bank statements (-5)'); }
  if (flat['bank.gambling_pct_net_monthly'] > 10) { s -= 5; why.push('Gambling above 10% of income (-5)'); }
  if (flat['credit.unpaid_default_count'] > 0) { s -= 8; why.push('Unpaid default on file (-8)'); }
  const lp = row.pricingDetail?.lenderPolicy;
  if (lp?.appetite === 'outside') { s -= 12; why.push(`Risk outside the lender's usual appetite for its ${lp.segment.replace('_', ' ')} pricing (-12)`); }
  else if (lp?.appetite === 'edge') { s -= 5; why.push(`Risk at the edge of the lender's usual appetite (-5)`); }
  if (lp?.headroom?.edge > 0.6) { const d = -Math.round(6 * (lp.headroom.edge - 0.6) / 0.4); if (d) { s += d; why.push(`Close to the lender's limits: ${lp.headroom.binding.slice(0, 2).map((b) => b.fact).join(', ')} (${d})`); } }
  const lvr = structure.grossLvrPct;
  if (Number.isFinite(lvr) && lvr > 110) { const d = -Math.min(10, (lvr - 110) / 4); s += d; why.push(`Loan is ${Math.round(lvr)}% of the asset value (${Math.round(d)})`); }
  s = Math.round(clamp(s, 1, 97));
  return { score: s, band: s >= 75 ? 'strong' : s >= 60 ? 'good' : s >= 40 ? 'fair' : 'weak', drivers: why };
}

// ---------- 4. structure options ----------
function structureVariants(flat, leaf, row0) {
  const out = [];
  const amt = flat['application.loan_amount'], term = flat['application.term_months'], balloon = flat['application.balloon_pct'] ?? 0;
  const dep = flat['application.deposit_amount'] ?? 0, naf = flat['application.net_amount_financed'];
  if (Number.isFinite(amt)) for (const f of [0.95, 0.9, 0.8, 0.7]) {
    const d = Math.round((amt * (1 - f)) / 500) * 500;
    if (d <= 0) continue;
    out.push({ lever: 'deposit', size: d / amt, text: `Add ${aud(d)} deposit or trade-in equity (borrow ${aud(amt - d)})`,
      change: { 'application.loan_amount': amt - d, 'application.deposit_amount': dep + d, ...(Number.isFinite(naf) ? { 'application.net_amount_financed': Math.max(1, naf - d) } : {}) } });
  }
  if (Number.isFinite(term)) for (const t of [24, 36, 48, 60, 72, 84]) if (t !== term) out.push({ lever: 'term', size: Math.abs(t - term) / Math.max(term, 1) * 0.5, text: `Change the term to ${t} months`, change: { 'application.term_months': t } });
  if (balloon > 0) for (const b of [0, 10, 20, 30].filter((b) => b < balloon)) out.push({ lever: 'balloon', size: (balloon - b) / 100, text: b ? `Reduce the balloon to ${b}%` : 'Remove the balloon', change: { 'application.balloon_pct': b } });
  if (leaf.regime === 'commercial') for (const lvl of ['low_doc', 'easy_doc', 'mid_doc', 'full_doc']) if (lvl !== flat['business.doc_level']) {
    out.push({ lever: 'documentation', size: 0.3, text: `Apply as ${lvl.replace('_', ' ')}`, change: { 'business.doc_level': lvl } });
  }
  return out;
}
function exploreStructures(base, args, leaf, { maxOptions = 6 } = {}) {
  const before = new Map(base.matches.map((r) => [keyOf(r), outcomeOf(r)]));
  const options = [];
  for (const v of structureVariants(args.customer, leaf)) {
    const res = safeMatch({ ...args, customer: { ...args.customer, ...v.change } });
    if (!res) continue;
    const unlocks = [];
    for (const row of res.matches) {
      const k = keyOf(row), b = before.get(k), a = outcomeOf(row);
      if (b && OUTCOME_RANK[a] < OUTCOME_RANK[b] && (b === 'outside_policy' || b === 'refer')) {
        unlocks.push({ lenderId: row.lenderId, lender: row.lender, productId: row.productId, from: b, to: a,
          rate: row.pricing?.indicativeAnnualRate ?? null });
      }
    }
    if (unlocks.length) options.push({ ...v, unlocks });
  }
  // best option per lender = smallest change that gives its best outcome
  const best = {};
  for (const o of options) for (const u of o.unlocks) {
    const k = u.lenderId + '|' + u.productId, cur = best[k];
    if (!cur || OUTCOME_RANK[u.to] < OUTCOME_RANK[cur.to] || (u.to === cur.to && o.size < cur.size)) best[k] = { ...u, change: o.change, text: o.text, size: o.size, lever: o.lever };
  }
  const ranked = options.map((o) => ({ ...o, value: o.unlocks.reduce((s, u) => s + (u.to === 'fit' || u.to === 'fit_pending' ? 1 : 0.5), 0) / (0.3 + o.size) }))
    .sort((a, b) => b.value - a.value);
  // keep one option per lever unless a different one unlocks someone new
  const shown = [], covered = new Set();
  for (const o of ranked) {
    const fresh = o.unlocks.filter((u) => !covered.has(u.lenderId + '|' + u.productId));
    if (!fresh.length) continue;
    fresh.forEach((u) => covered.add(u.lenderId + '|' + u.productId));
    shown.push({ lever: o.lever, change: o.change, description: o.text,
      unlocks: o.unlocks.map(({ lender, lenderId, productId, from, to }) => ({ lender, lenderId, productId, from, to })) });
    if (shown.length >= maxOptions) break;
  }
  return { options: shown, bestByLender: best };
}

// ---------- 5. next questions (value of information) ----------
function nextQuestions(lenders, { limit = 6 } = {}) {
  const score = {};
  for (const l of lenders) {
    if (l.decision.status === 'decline') continue;
    const worth = (l.outlook.score / 100) * (1 + (l.rankScore ?? 0));
    for (const b of l.blockingFacts) {
      const e = (score[b.fact] ??= { fact: b.fact, value: 0, lenders: [], declinesOn: {} });
      e.value += worth; e.lenders.push(l.lender);
      if (b.declinesOn.length) e.declinesOn[l.lender] = b.declinesOn;
    }
  }
  return Object.values(score).sort((a, b) => b.value - a.value).slice(0, limit).map((e) => {
    const def = FACTS[e.fact] ?? {};
    const act = SOURCE_ACTION[def.source];
    return { fact: e.fact, question: PROMPTS[e.fact] ?? (act ? `${act} ${e.fact.replace(/[._]/g, ' ')}` : `Confirm ${e.fact.replace(/[._]/g, ' ')}`),
      source: def.source ?? null, answeredBy: def.source === 'intake' || !def.source ? 'customer' : def.source,
      unlocks: [...new Set(e.lenders)], value: round(e.value, 2),
      declineRisk: Object.entries(e.declinesOn).slice(0, 3).map(([lender, vals]) => ({ lender, declinesWhen: vals.slice(0, 4) })) };
  });
}

// ---------- main entry point ----------
// Electric and green vehicle summary: each lender's EV category for this vehicle, grouped, and the best EV pricing.
const EV_ORDER = ['dedicated_ev_rate', 'ev_discount', 'ev_structure', 'ev_restriction', 'ev_eligibility_only', 'not_in_policy'];
function evFinanceFor(lenders, powertrain, flat) {
  const electrified = ['bev', 'phev', 'hybrid'].includes(powertrain) || flat['asset.is_green'] === true;
  if (!electrified) return null;
  const rows = lenders.filter((l) => l.pricing?.greenVehicle && l.pricing.greenVehicle.category !== 'not_offered').map((l) => {
    const g = l.pricing.greenVehicle;
    const evPct = (g.applied ?? []).reduce((a, x) => a + (x.ratePct ?? 0), 0);
    return { lenderId: l.lenderId, lender: l.lender, productId: l.productId, product: l.product, category: g.category,
      eligible: g.eligible, decision: l.decision.status, rate: l.pricing.rate, evDiscountPct: evPct || null, greenCell: g.greenCell?.label ?? null,
      conditions: g.conditions, toConfirm: g.toConfirm };
  });
  const categories = Object.fromEntries(EV_ORDER.map((c) => [c, rows.filter((r) => r.category === c)]).filter(([, v]) => v.length));
  const best = rows.filter((r) => r.decision !== 'decline' && r.rate != null && (r.evDiscountPct || r.greenCell))
    .sort((a, b) => a.rate - b.rate).slice(0, 3);
  const notEligible = rows.filter((r) => r.eligible === false && ['dedicated_ev_rate', 'ev_discount'].includes(r.category)).map((r) => r.lender);
  return { version: 'green-vehicle-1.0', powertrain: powertrain ?? 'green (type not given)', categories, bestEvPriced: best,
    notEligibleForThisPowertrain: [...new Set(notEligible)],
    note: powertrain ? null : 'The vehicle is flagged green but its powertrain is unknown: each lender\'s own green definition is applied once it is known (battery electric, plug-in hybrid or hybrid).' };
}

export function recommend({ customer, lenderFacts = {}, verifiedTerms = [], mode = 'broker_review', asOf = new Date().toISOString().slice(0, 10),
  preference = 'balanced', brokerSettings = DEFAULT_BROKER_SETTINGS, calibration = null, evidence = {},
  options = {} } = {}) {
  const t0 = Date.now();
  const { flat, notes } = cleanCustomer(customer);
  const args = { customer: flat, lenderFacts, verifiedTerms, mode, asOf };
  const base = match(args);
  const leaf = LEAVES[flat['application.product']];
  const weights = PREFERENCES[preference] ?? PREFERENCES.balanced;
  const result = {
    agentVersion: AGENT_VERSION, asOf, mode, product: base.product, preference, catalogFingerprint: base.catalogFingerprint,
    calibration: calibration ? { version: calibration.version, decisions: calibration.approval?.n ?? 0, ready: !!calibration.approval?.ready } : null,
    outcome: base.outcome, productIssue: base.productIssue ?? null, inputNotes: notes, coverage: base.coverage,
  };
  if (base.outcome !== 'evaluated') {
    const better = base.productIssue?.better;
    if (better && !options._redirected) {
      // The entered asset belongs to another product (for example a 12 t truck on the medium truck product): assess that one.
      const alt = recommend({ customer: { ...flat, 'application.product': better.id }, lenderFacts, verifiedTerms, mode, asOf, preference, brokerSettings,
        calibration, evidence, options: { ...options, _redirected: true } });
      return { ...alt, redirectedFrom: { product: base.product, reason: base.productIssue.message, to: better.id },
        inputNotes: [...alt.inputNotes, `Assessed as ${better.label ?? better.id}: ${base.productIssue.message}`],
        summary: `${base.productIssue.message} Assessed as ${better.label ?? better.id} instead. ` + alt.summary };
    }
    return { ...result, summary: summaryFor(result, [], [], []), recommendations: [], lenders: [], nextQuestions: [], structureOptions: [] };
  }

  const probe = options.probe === false ? { perRow: {}, calls: 0, probed: 0 } : probeMissing(base, args, options);
  const eng = enginePricing(flat, lenderFacts, leaf, asOf, brokerSettings);
  const ls = base.loanStructure;
  const structure = { amount: ls.amount ?? flat['application.loan_amount'], months: ls.termMonths ?? flat['application.term_months'],
    balloon: Number.isFinite(flat['application.balloon_pct']) ? (flat['application.balloon_pct'] * (ls.amount ?? flat['application.loan_amount'])) / 100 : 0, grossLvrPct: ls.grossLvrPct };
  // One risk assessment per recommendation (anika-pricing-2.0); options.pricingFacts adds inputs the matcher
  // doesn't take (for example pricing.assets_total from the journey).
  const pricingFacts = { ...flat, ...(options.pricingFacts ?? {}), 'application.loan_amount': structure.amount, 'application.term_months': structure.months };
  let pricingModel = null;
  const powertrain = flat['asset.powertrain'] ?? (flat['asset.is_battery_electric'] === true ? 'bev' : null);
  try {
    const risk = assessRisk(pricingFacts, { leafId: leaf.id });
    pricingModel = { risk, market: marketRate(risk, pricingFacts), facts: pricingFacts };
  } catch (e) { notes.push(`Risk pricing model skipped: ${e.message}`); }
  const confirmedByKey = new Map((base.lenderComparison ?? []).filter((c) => c.price).map((c) => [c.lenderId + '|' + c.productId, c]));
  const received = new Set(evidence.documentsReceived ?? []);
  const verifiedAll = evidence.verified === true;

  const lenders = base.matches.map((row) => {
    const k = keyOf(row), o = outcomeOf(row);
    const facts = probe.perRow[k] ?? [];
    const blockingFacts = facts.filter((f) => f.blocking);
    const toVerify = [...facts.filter((f) => !f.blocking).map((f) => f.fact), ...row.missingFacts.filter((f) => f.startsWith('lender.'))];
    const pricingDetail = priceRow(row, eng[k], { structure, regime: leaf.regime, calibration, confirmed: confirmedByKey.get(k), pricingModel, powertrain });
    const enriched = { ...row, pricingDetail };
    const outlook = outlookFor(enriched, o === 'fit_pending' && blockingFacts.length ? 'fit_pending' : o, blockingFacts, flat, structure);
    // conditions: documents the policy requires, facts to verify, referrals to clear
    const docs = row.policyDocumentChecklist.filter((d) => d.submissionStatus === 'required_for_submission')
      .map((d) => ({ type: 'document', id: d.document ?? (d.one_of ?? []).join('/'), label: (d.document === 'other' ? d.detail : null) ?? (d.one_of ? d.one_of.join(' or ') : d.document ?? 'document').replace(/_/g, ' '),
        received: received.has(d.document) || (d.one_of ?? []).some((x) => received.has(x)) }));
    const trig = row.triggeredDocuments.map((d) => ({ type: 'document', id: d.document, label: d.text ?? String(d.document).replace(/_/g, ' '), received: received.has(d.document) }));
    const conditions = [...docs, ...trig, ...toVerify.map((f) => ({ type: 'verify_fact', id: f, label: PROMPTS[f] ?? f, received: verifiedAll }))];
    if (!verifiedAll) conditions.push({ type: 'verify_fact', id: 'verification', label: leaf.regime === 'commercial'
      ? 'Verify the declared facts: director credit files, ABN/GST history and business financials'
      : 'Verify the declared facts: credit file, income and bank statements', received: false });
    if (row.directorScoreEvidence?.verified === false) conditions.push({ type: 'verify_fact', id: 'business.director_min_score', label: 'Verify the self-reported director credit scores with a bureau pull', received: false });
    const open = conditions.filter((c) => !c.received);
    let status, why;
    if (o === 'outside_policy') { status = 'decline'; why = row.policyChecks.conflicts[0]?.text ?? row.policyChecks.conflicts[0]?.code ?? 'Outside lender policy'; }
    else if (blockingFacts.length) { status = 'needs_information'; why = `Answer ${blockingFacts.map((b) => b.fact).slice(0, 3).join(', ')}: each can change this lender's decision`; }
    else if (o === 'refer') { status = 'refer'; why = row.policyChecks.referrals[0]?.text ?? row.policyChecks.referrals[0]?.code ?? 'Lender review required'; }
    else if (open.length || outlook.score < 70) { status = 'conditional'; why = open.length ? `${open.length} condition${open.length > 1 ? 's' : ''} to meet before submission` : 'Outlook below 70: expect lender conditions'; }
    else { status = 'approve_in_principle'; why = 'Inside policy, facts verified, no open conditions'; }
    const approvalProbability = status === 'decline' ? { value: 0, calibrated: true, basis: 'policy exclusion' }
      : approvalFromCalibration(calibration, row.lenderId, outlook.score) ?? { value: null, calibrated: false, status: 'uncalibrated', outlookIndex: outlook.score };
    return {
      lenderId: row.lenderId, lender: row.lender, productId: row.productId, product: row.product, logo: logoFor(row.lenderId), logoAsset: row.logoAsset,
      policyVersion: row.policyVersion, policyStatus: row.policyStatus, segment: row.segment, tier: row.tier,
      decision: { status, why, policyState: row.state, likelyOutcome: o },
      outlook, approvalProbability, pricing: pricingDetail,
      blockingFacts, factsToVerify: toVerify, conditions, openConditions: open.length,
      conflicts: row.policyChecks.conflicts.map(({ code, text, evidence: ev }) => ({ code, text, evidence: ev })),
      referrals: row.policyChecks.referrals.map(({ code, text, evidence: ev }) => ({ code, text, evidence: ev })),
      revenue: eng[k]?.rem ? { commission: round(eng[k].rem.commission, 0), fee: round(eng[k].rem.fee, 0), total: round(eng[k].rem.revenue, 0), known: eng[k].rem.known, excludedFromRanking: true } : null,
      sources: row.sources,
    };
  });

  // structure options
  const struct = options.whatIf === false ? { options: [], bestByLender: {} } : exploreStructures(base, args, leaf, options);
  for (const l of lenders) {
    const fix = struct.bestByLender[l.lenderId + '|' + l.productId];
    if (fix && (l.decision.status === 'decline' || l.decision.status === 'refer')) l.fixableBy = { change: fix.change, description: fix.text, becomes: fix.to };
  }

  // ranking (customer first)
  const cand = lenders.filter((l) => l.decision.status !== 'decline');
  const metric = weights.metric === 'monthly' ? 'monthlyRepayment' : 'comparisonRate';
  const vals = cand.map((l) => l.pricing[metric]).filter(Number.isFinite);
  const lo = Math.min(...vals);
  // Cost score on an absolute scale: 5 points of comparison rate (or 25% more repayment) above the cheapest scores 0,
  // so small rate differences don't outweigh a much stronger approval outlook.
  const span = metric === 'monthlyRepayment' ? lo * 0.25 : 5;
  const STATUS_FACTOR = { approve_in_principle: 1, conditional: 1, needs_information: 0.85, refer: 0.8 };
  for (const l of cand) {
    const v = l.pricing[metric];
    const cost = Number.isFinite(v) ? clamp(1 - (v - lo) / span) : 0.25;
    const f = STATUS_FACTOR[l.decision.status] ?? 0.8;
    l.rankScore = round(f * (weights.cost * cost + weights.approval * (l.outlook.score / 100) + weights.certainty * l.pricing.certainty), 4);
    l.rankComponents = { cost: round(cost, 3), approval: round(l.outlook.score / 100, 3), certainty: l.pricing.certainty, decisionFactor: f };
  }
  cand.sort((a, b) => b.rankScore - a.rankScore);
  // one product per lender in the recommendations
  const seen = new Set(), top = [];
  for (const l of cand) { if (seen.has(l.lenderId)) continue; seen.add(l.lenderId); top.push(l); if (top.length === 3) break; }
  const recommendations = top.map((l, i) => ({ rank: i + 1, lenderId: l.lenderId, lender: l.lender, logo: l.logo, productId: l.productId, product: l.product,
    decision: l.decision.status, outlook: l.outlook, approvalProbability: l.approvalProbability, pricing: pickPricing(l.pricing),
    why: whyFor(l, i, top), nextSteps: stepsFor(l) }));
  const questions = nextQuestions(lenders, options);
  const counts = lenders.reduce((m, l) => ({ ...m, [l.decision.status]: (m[l.decision.status] ?? 0) + 1 }), {});
  const markers = markersFor(cand);
  return {
    ...result, decisionCounts: counts, markers,
    summary: summaryFor(result, recommendations, questions, struct.options, counts, lenders.length),
    recommendations, nextQuestions: questions, structureOptions: struct.options,
    lenders: lenders.sort((a, b) => (b.rankScore ?? -1) - (a.rankScore ?? -1)),
    risk: { anikaRisk: base.anikaRisk, borrowerQuality: base.universalBorrowerQuality, loanStructure: base.loanStructure },
    evFinance: evFinanceFor(lenders, powertrain, flat),
    pricingModel: pricingModel ? { version: PRICING_MODEL_VERSION, riskIndex: pricingModel.risk.R, grade: pricingModel.risk.grade,
      confidence: pricingModel.risk.confidence, probabilityOfDefault: pricingModel.risk.pd, lossGivenDefault: pricingModel.risk.lgd,
      expectedLoss: pricingModel.risk.expectedLoss, productFamily: pricingModel.risk.family, marketRate: pricingModel.market.rate,
      marketRateComponents: pricingModel.market.components, factors: pricingModel.risk.factors, servicing: pricingModel.risk.servicing } : null,
    confirmedShortlist: base.shortlist,
    guardrails: {
      ranking: 'Customer cost (scenario comparison rate incl. fees), approval outlook and pricing certainty. Commission and broker revenue are excluded.',
      approvalProbability: calibration?.approval?.ready ? 'Calibrated from recorded lender outcomes' : 'Not shown as a probability until recorded lender outcomes calibrate the outlook index (outcomes.mjs)',
      pricing: 'Indicative unless method is confirmed_offer. Present the lender comparison rate only with its verified reference amount and term.',
      policies: mode === 'broker_review' ? 'Broker review mode: draft policies included; assessor review required before submission' : 'Published policies only',
    },
    diagnostics: { matchCalls: 1 + probe.calls + (options.whatIf === false ? 0 : structureVariants(flat, leaf).length), factsProbed: probe.probed, ms: Date.now() - t0 },
  };
}

function pickPricing(p) {
  return { method: p.method, rate: p.rate, interval: p.interval, comparisonRate: p.comparisonRate, comparisonRates: p.comparisonRates,
    rateFactors: p.rateFactors, lenderPolicy: p.lenderPolicy, greenVehicle: p.greenVehicle, pricingModel: p.pricingModel, monthlyRepayment: p.monthlyRepayment,
    totalCost: p.totalCost, brokerFee: p.brokerFee ?? null, assumptions: p.assumptions };
}
function markersFor(cand) {
  const pick = (f) => { const xs = cand.filter((l) => Number.isFinite(f(l))); return xs.length ? xs.reduce((a, b) => (f(b) < f(a) ? b : a)) : null; };
  const m = (l) => l && { lenderId: l.lenderId, lender: l.lender, productId: l.productId };
  const best = cand.reduce((a, b) => (!a || b.outlook.score > a.outlook.score ? b : a), null);
  return { lowestComparisonRate: m(pick((l) => l.pricing.comparisonRate)), lowestRepayment: m(pick((l) => l.pricing.monthlyRepayment)),
    lowestTotalCost: m(pick((l) => l.pricing.totalCost)), strongestOutlook: m(best) };
}
function whyFor(l, i, top) {
  const out = [];
  const p = l.pricing;
  if (Number.isFinite(p.rate)) out.push(`${p.method === 'confirmed_offer' ? 'Confirmed' : 'Indicative'} rate ${p.rate.toFixed(2)}% p.a.${p.comparisonRate ? `, ${p.comparisonRate.toFixed(2)}% including fees` : ''}${p.monthlyRepayment ? `, about ${aud(p.monthlyRepayment)} a month` : ''}`);
  else out.push('Lender prices by quote: request one');
  out.push(`Approval outlook ${l.outlook.band} (${l.outlook.score}/100)${l.approvalProbability?.calibrated && l.approvalProbability.value != null ? `, calibrated approval ${Math.round(l.approvalProbability.value * 100)}%` : ''}`);
  if (l.decision.status === 'needs_information') out.push(`Still open: ${l.blockingFacts.map((b) => b.fact).join(', ')}`);
  if (l.referrals.length) out.push(`Referral: ${l.referrals[0].text ?? l.referrals[0].code}`);
  if (l.outlook.drivers[0]) out.push(l.outlook.drivers[0]);
  return out;
}
function stepsFor(l) {
  const s = [];
  if (l.blockingFacts.length) s.push(`Ask: ${l.blockingFacts.map((b) => PROMPTS[b.fact] ?? b.fact).slice(0, 2).join(' ')}`);
  if (l.decision.status === 'refer') s.push('Call the lender BDM with the referral points before submitting');
  if (l.pricing.method !== 'confirmed_offer') s.push('Request a lender quote to confirm the rate');
  const docs = l.conditions.filter((c) => c.type === 'document' && !c.received).slice(0, 4).map((c) => c.label);
  if (docs.length) s.push(`Collect: ${docs.join(', ')}`);
  return s;
}
function summaryFor(result, recs, questions, structures, counts = {}, total = 0) {
  if (result.outcome !== 'evaluated') return `No lender assessment: ${result.outcome.replace(/_/g, ' ')}${result.productIssue?.message ? ` (${result.productIssue.message})` : ''}.`;
  const parts = [`Assessed ${total} lender product${total === 1 ? '' : 's'}: ${Object.entries(counts).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(', ')}.`];
  if (recs[0]) {
    const r = recs[0], p = r.pricing;
    parts.push(`Best match: ${r.lender} (${r.product})${Number.isFinite(p.rate) ? ` at an indicative ${p.rate.toFixed(2)}% p.a.` : ''}, outlook ${r.outlook.band}.`);
  } else parts.push('No lender is currently a match.');
  if (questions[0]) parts.push(`Most useful next question: ${questions[0].question} (affects ${questions[0].unlocks.length} lender${questions[0].unlocks.length === 1 ? '' : 's'}).`);
  if (structures[0]) parts.push(`Restructure option: ${structures[0].description} moves ${structures[0].unlocks.length} lender${structures[0].unlocks.length === 1 ? '' : 's'} into policy or review.`);
  return parts.join(' ');
}

export { probeValues, PROMPTS as factPrompts };
