// Anika risk-based pricing model (anika-pricing-2.0).
//
// Predicts the interest rate a customer is likely to be offered from what they have told us, and the comparison
// rate that goes with it. Every step is a closed-form formula with published weights, so each prediction can be
// explained factor by factor and replayed exactly.
//
//   1. Living costs   L  = max(declared, B_household × I_postcode × (1 + 0.15 × income band))
//   2. Servicing      NSR = net income / (L + housing + commitments + new repayment at rate + 3% buffer)
//   3. Factor scores  x_k ∈ [0, 1] (0 = lowest risk); unknown factors take a cautious prior p_k
//   4. Risk index     R  = Σ_k w_k · x_k                       (weights sum to 1; confidence = Σ known w_k)
//   5. Default        PD = 1 / (1 + e^-(α + β·R))              annual probability of default
//   6. Loss           LGD by security (unsecured 0.80, secured 0.40–0.75 by LVR); EL = PD × LGD
//   7. Market rate    r_m = base(product) + γ·100·EL + term premium + small-loan premium + balloon premium
//   8. Lender rate    u = clip((R − L_s)/(U_s − L_s)) within the lender's segment window;
//                     r = clip(λ·(lo + (hi − lo)·u) + (1 − λ)·r_m, lo, hi) + lender loadings  (exact grid cell: lender's rate)
//   9. Comparison     nominal annual IRR of amount financed against repayments, fees and balloon (ASIC benchmark
//                     $30,000 over 5 years, and the customer's own amount and term)
//
// Parameters are expert priors set from published lender pricing, not yet fitted to outcomes: record quotes and
// decisions (outcomes.mjs) and refit PARAMS before relying on them. Age and location loadings in particular need
// statistical support and legal review before use in a live credit decision (Age Discrimination Act s 37;
// indirect discrimination). Dependants and relationship status only change living costs, never the risk score.

export const PRICING_MODEL_VERSION = 'anika-pricing-2.0';

const clip = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const has = (v) => v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v));
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const combine = (sev) => 1 - sev.reduce((a, s) => a * (1 - clip(s)), 1);

export const PARAMS = {
  // Factor weights (sum to 1) and the prior used when a factor isn't known yet.
  weights: {
    credit_score: 0.20, adverse_credit: 0.12, servicing: 0.14, employment: 0.10, income: 0.06,
    residence: 0.08, balance_sheet: 0.08, applicant: 0.06, location: 0.03, loan_structure: 0.08, bank_conduct: 0.05,
  },
  prior: {
    credit_score: 0.40, adverse_credit: 0.15, servicing: 0.40, employment: 0.35, income: 0.35,
    residence: 0.35, balance_sheet: 0.35, applicant: 0.20, location: 0.30, loan_structure: 0.30, bank_conduct: 0.15,
  },
  // An average applicant (used to explain each factor's effect).
  baseline: {
    credit_score: 0.35, adverse_credit: 0.05, servicing: 0.35, employment: 0.25, income: 0.30,
    residence: 0.30, balance_sheet: 0.35, applicant: 0.17, location: 0.25, loan_structure: 0.30, bank_conduct: 0.05,
  },
  labels: {
    credit_score: 'Credit score', adverse_credit: 'Credit history', servicing: 'What you can afford', employment: 'Employment',
    income: 'Income', residence: 'Living situation', balance_sheet: 'Assets and debts', applicant: 'Age and residency',
    location: 'Where you live', loan_structure: 'Loan term and structure', bank_conduct: 'Bank account conduct',
  },
  grades: [[0.12, 'A+'], [0.20, 'A'], [0.30, 'B'], [0.42, 'C'], [0.55, 'D'], [Infinity, 'E']],
  pd: { alpha: -5.0, beta: 6.0 },
  lgd: { unsecured: 0.80, commercial_unsecured: 0.85, secured_base: 0.40, secured_lvr_slope: 0.35 },
  // base = funding cost + operating cost + target margin for an excellent applicant, % p.a.
  base: {
    consumer_unsecured: 6.9, consumer_secured: 6.2, consumer_vehicle: 5.9, consumer_leisure: 6.2,
    commercial_vehicle: 5.6, commercial_equipment: 6.0, commercial_unsecured: 9.0,
  },
  elMultiplier: 1.6,          // expected loss → rate, including capital for unexpected loss
  termPremiumPerYear: 0.12,   // % p.a. per year beyond 3 years
  smallLoan: { below: 10000, maxPremium: 2.0 },
  balloonPremium: { above: 30, premium: 0.25 },
  segmentWindows: { prime: [0.08, 0.40], near_prime: [0.15, 0.55], sub_prime: [0.25, 0.75], specialist: [0.30, 0.85] },
  lenderBlend: 0.7,           // λ: weight on the lender's own published range vs the market formula
  interval: { min: 0.06, unknown: 0.22 },
  servicingBufferPct: 3.0,
  cardRepaymentPctOfLimit: 3.8,
  // Living-cost benchmark (monthly, excluding housing). Illustrative household benchmarks in the style of HEM.
  living: { single: 1650, couple: 2500, perDependant: 480, incomeBandUplift: 0.15 },
  // Postcode cost-of-living index and location risk. Capital-city ranges by first digits (Australia Post ranges).
  postcode: [
    { name: 'Sydney', from: 2000, to: 2234, index: 1.12, risk: 0.20 }, { name: 'Canberra', from: 2600, to: 2620, index: 1.06, risk: 0.15 },
    { name: 'Canberra', from: 2900, to: 2920, index: 1.06, risk: 0.15 }, { name: 'Regional NSW', from: 2235, to: 2999, index: 0.96, risk: 0.30 },
    { name: 'Melbourne', from: 3000, to: 3207, index: 1.04, risk: 0.20 }, { name: 'Melbourne', from: 3335, to: 3341, index: 1.04, risk: 0.20 },
    { name: 'Melbourne', from: 3427, to: 3442, index: 1.04, risk: 0.20 }, { name: 'Melbourne', from: 3750, to: 3810, index: 1.04, risk: 0.20 },
    { name: 'Melbourne', from: 3910, to: 3920, index: 1.04, risk: 0.20 }, { name: 'Melbourne', from: 3926, to: 3944, index: 1.04, risk: 0.20 },
    { name: 'Melbourne', from: 3975, to: 3978, index: 1.04, risk: 0.20 }, { name: 'Regional VIC', from: 3208, to: 3999, index: 0.95, risk: 0.30 },
    { name: 'Brisbane', from: 4000, to: 4207, index: 1.00, risk: 0.20 }, { name: 'Gold Coast and Sunshine Coast', from: 4208, to: 4287, index: 1.02, risk: 0.25 },
    { name: 'Sunshine Coast', from: 4550, to: 4575, index: 1.01, risk: 0.25 }, { name: 'Northern and western QLD', from: 4700, to: 4899, index: 1.03, risk: 0.45 },
    { name: 'Regional QLD', from: 4288, to: 4999, index: 0.95, risk: 0.30 }, { name: 'Adelaide', from: 5000, to: 5199, index: 0.97, risk: 0.20 },
    { name: 'Regional SA', from: 5200, to: 5799, index: 0.93, risk: 0.35 }, { name: 'Perth', from: 6000, to: 6199, index: 1.00, risk: 0.20 },
    { name: 'Remote WA', from: 6700, to: 6799, index: 1.10, risk: 0.50 }, { name: 'Regional WA', from: 6200, to: 6699, index: 0.97, risk: 0.35 },
    { name: 'Hobart', from: 7000, to: 7099, index: 0.98, risk: 0.25 }, { name: 'Regional TAS', from: 7100, to: 7799, index: 0.93, risk: 0.35 },
    { name: 'Darwin', from: 800, to: 832, index: 1.06, risk: 0.35 }, { name: 'Regional NT', from: 833, to: 899, index: 1.10, risk: 0.55 },
  ],
};

// ── living costs and servicing ──────────────────────────────────────────────────────────────────────────────
export function postcodeArea(postcode) {
  const n = Number.parseInt(String(postcode ?? '').trim(), 10);
  if (!Number.isFinite(n)) return null;
  const hit = PARAMS.postcode.find((p) => n >= p.from && n <= p.to);
  return hit ? { postcode: String(postcode).padStart(4, '0'), ...hit } : { postcode: String(postcode), name: 'Australia', index: 1.0, risk: 0.30 };
}

export function pmt(ratePct, months, principal, balloon = 0) {
  const i = ratePct / 1200;
  if (months <= 0) return principal;
  if (i === 0) return (principal - balloon) / months;
  return (principal - balloon / (1 + i) ** months) * i / (1 - (1 + i) ** -months);
}

export function livingCosts(f) {
  const couple = ['married', 'de_facto'].includes(f['applicant.relationship_status']) || f['application.applicant_count'] === 2;
  const dependants = Math.max(0, Math.min(6, f['applicant.dependants'] ?? 0));
  const area = postcodeArea(f['applicant.postcode'] ?? f['property.postcode']);
  const gross = f['income.gross_annual'];
  const band = has(gross) ? clip((gross - 60000) / 140000) : 0;
  const benchmark = ((couple ? PARAMS.living.couple : PARAMS.living.single) + dependants * PARAMS.living.perDependant)
    * (area?.index ?? 1) * (1 + PARAMS.living.incomeBandUplift * band);
  const declared = f['expenses.declared_monthly'];
  return { benchmark: round(benchmark, 0), declared: has(declared) ? round(declared, 0) : null,
    assessed: round(Math.max(benchmark, declared ?? 0), 0), household: couple ? 'couple' : 'single', dependants, area };
}

function commitments(f) {
  let monthly = 0, balance = 0, limits = 0;
  for (const li of f['liabilities.list'] ?? []) {
    const lim = Number(li.limit) || 0, bal = Number(li.balance) || 0;
    const m = Number(li.repayment_monthly ?? li.amount ?? li.monthly) || 0;
    const card = /card|credit/i.test(String(li.type ?? ''));
    monthly += card ? Math.max(m, Math.max(lim, bal) * PARAMS.cardRepaymentPctOfLimit / 100) : m;
    balance += bal; limits += card ? lim : 0;
  }
  return { monthly, balance, cardLimits: limits };
}

export function servicing(f, ratePct) {
  const net = f['income.net_monthly'];
  const living = livingCosts(f);
  const debt = commitments(f);
  const months = f['application.term_months'] ?? 60, amount = f['application.loan_amount'] ?? 0;
  const balloon = amount * (f['application.balloon_pct'] ?? 0) / 100;
  const repayment = amount ? pmt(ratePct + PARAMS.servicingBufferPct, months, amount, balloon) : 0;
  const housing = f['expenses.housing_monthly'] ?? 0;
  const outgoings = living.assessed + housing + debt.monthly + repayment;
  if (!has(net) || net <= 0) return { known: false, living, debt, repayment: round(repayment, 0) };
  return { known: true, living, debt, net: round(net, 0), housing: round(housing, 0), repayment: round(repayment, 0),
    outgoings: round(outgoings, 0), surplus: round(net - outgoings, 0), nsr: round(net / outgoings, 3),
    dsr: round(100 * (debt.monthly + repayment) / net, 1) };
}

// ── factor scores ───────────────────────────────────────────────────────────────────────────────────────────
function creditScore(f) {
  const eq = f['credit.equifax_comprehensive'] ?? f['credit.equifax_consumer_only'];
  if (has(eq)) return { x: clip((900 - eq) / 500), detail: `Equifax ${eq}` };
  const one = f['credit.equifax_one_score'];
  if (has(one)) return { x: clip((800 - one) / 450), detail: `Equifax One ${one}` };
  const ex = f['credit.experian_score'];
  if (has(ex)) return { x: clip((800 - ex) / 450), detail: `Experian ${ex}` };
  const dir = f['business.director_min_score'];
  if (has(dir)) return { x: clip((900 - dir) / 500), detail: `Director score ${dir}` };
  return null;
}

function adverseCredit(f) {
  const keys = ['credit.unpaid_default_count', 'credit.unpaid_financial_default_count', 'credit.paid_default_count', 'credit.bankruptcy_ever',
    'credit.part_ix', 'credit.judgement_count', 'credit.max_rhi_12m', 'credit.enquiries_6m'];
  if (!keys.some((k) => has(f[k]))) return null;
  const sev = [];
  if (f['credit.unpaid_financial_default_count'] > 0) sev.push(0.6);
  if (f['credit.unpaid_default_count'] > (f['credit.unpaid_financial_default_count'] ?? 0)) sev.push(0.3);
  if (f['credit.paid_default_count'] > 0) sev.push(f['credit.months_since_last_default'] > 24 ? 0.08 : 0.15);
  if (f['credit.bankruptcy_ever'] === true) { const y = f['credit.years_since_bankruptcy'] ?? 0; sev.push(y < 1 ? 1 : y < 2 ? 0.8 : y < 5 ? 0.5 : 0.25); }
  if (f['credit.part_ix'] === true) sev.push(0.7);
  if (f['credit.judgement_count'] > 0) sev.push(0.4);
  if (f['credit.max_rhi_12m'] >= 2) sev.push(0.4); else if (f['credit.max_rhi_12m'] >= 1) sev.push(0.15);
  if (f['credit.enquiries_6m'] > 3) sev.push(clip((f['credit.enquiries_6m'] - 3) / 8) * 0.4);
  const x = combine(sev);
  return { x, detail: sev.length ? `${sev.length} adverse ${sev.length === 1 ? 'item' : 'items'}` : 'Clear' };
}

function servicingFactor(svc) {
  if (!svc.known) return null;
  const x = svc.surplus < 0 ? 1 : clip((1.6 - svc.nsr) / 0.8);
  return { x, detail: `Surplus $${svc.surplus}/month, net surplus ratio ${svc.nsr}` };
}

const EMP_BASE = { payg_full_time: 0, payg_part_time: 0.12, contract: 0.22, casual: 0.35, self_employed: 0.30, retired: 0.25, centrelink: 0.60, other: 0.50 };
function employment(f) {
  const et = f['employment.type'];
  if (f['application.credit_regime'] === 'commercial' || (!has(et) && has(f['business.abn_months']))) {
    const abn = f['business.abn_months'];
    return has(abn) ? { x: clip(1 - abn / 48 + (f['business.gst_months'] === 0 ? 0.15 : 0)), detail: `ABN ${abn} months` } : null;
  }
  if (!has(et)) return null;
  const base = EMP_BASE[et] ?? 0.5;
  const m = et === 'self_employed' ? (f['employment.abn_months'] ?? f['employment.months_in_role']) : f['employment.months_in_role'];
  const tenure = has(m) ? Math.exp(-m / 12) : 0.5;
  const x = clip(base + (1 - base) * 0.6 * tenure + (f['employment.on_probation'] ? 0.1 : 0));
  return { x, detail: `${et.replace(/_/g, ' ')}${has(m) ? `, ${m} months` : ''}` };
}

function income(f) {
  const gross = f['income.gross_annual'];
  if (!has(gross)) return null;
  const amount = clip((80000 - gross) / 55000);
  const govt = (f['income.centrelink_share_pct'] ?? 0) / 100;
  const other = (f['income.other_sources'] ?? []).length ? 0.05 : 0;
  return { x: clip(0.6 * amount + 0.4 * govt + other), detail: `$${Math.round(gross).toLocaleString('en-AU')} a year${govt ? `, ${Math.round(govt * 100)}% government` : ''}` };
}

const LIVING_BASE = { own_outright: 0, mortgage: 0.05, renting: 0.40, boarding: 0.60, living_with_parents: 0.45, living_with_family_or_friends: 0.50, other: 0.60 };
function residence(f) {
  const ls = f['applicant.living_situation'];
  if (!has(ls) && !has(f['applicant.is_property_owner'])) return null;
  let x = LIVING_BASE[ls] ?? 0.4;
  if (f['applicant.is_property_owner'] === true) x = Math.min(x, 0.05);
  const mo = f['applicant.months_at_address'];
  x += has(mo) ? 0.2 * Math.exp(-mo / 18) : 0.05;
  return { x: clip(x), detail: `${String(ls ?? 'unknown').replace(/_/g, ' ')}${has(mo) ? `, ${mo} months at address` : ''}` };
}

function balanceSheet(f, debt) {
  const assets = f['pricing.assets_total'];
  const gross = f['income.gross_annual'];
  if (!has(assets) && !has(gross)) return null;
  const amount = f['application.loan_amount'] ?? 0;
  const dti = has(gross) && gross > 0 ? (debt.balance + amount) / gross : null;
  const net = has(assets) ? assets - debt.balance : null;
  const xDti = dti === null ? 0.35 : clip((dti - 1) / 4);
  const xNet = net === null ? 0.35 : net <= 0 ? 0.7 : clip(0.6 - (net / 100000) * 0.6);
  const owner = f['applicant.is_property_owner'] === true ? -0.1 : 0;
  return { x: clip(0.55 * xDti + 0.45 * xNet + owner), detail: `${dti === null ? '' : `debt ${dti.toFixed(1)}× income`}${net === null ? '' : `${dti === null ? '' : ', '}net assets $${Math.round(net).toLocaleString('en-AU')}`}` };
}

const RES_BASE = { au_citizen: 0, permanent_resident: 0.10, nz_citizen: 0.15, temporary_visa: 0.60 };
function applicant(f) {
  const age = f['applicant.age'], res = f['applicant.residency_status'];
  if (!has(age) && !has(res)) return null;
  const months = f['application.term_months'] ?? 60;
  const atEnd = has(age) ? age + months / 12 : null;
  const xa = !has(age) ? 0.1 : age < 21 ? 0.6 : age < 25 ? 0.3 : atEnd > 75 ? 0.6 : atEnd > 70 ? 0.35 : 0.05;
  let xr = RES_BASE[res] ?? 0.1;
  if (res === 'temporary_visa' && has(f['applicant.months_to_visa_expiry_at_maturity']) && f['applicant.months_to_visa_expiry_at_maturity'] < 0) xr = Math.min(1, xr + 0.3);
  // Two borrowers each liable for the whole loan carry less risk than one: a single borrower scores 0.15 on this part.
  const joint = f['application.applicant_count'] === 2;
  return { x: clip(0.45 * xa + 0.40 * xr + 0.15 * (joint ? 0 : 1)), detail: `${has(age) ? `age ${age}` : ''}${has(res) ? `${has(age) ? ', ' : ''}${res.replace(/_/g, ' ')}` : ''}${joint ? ', joint application' : ', single applicant'}` };
}

function location(area) {
  return area ? { x: area.risk, detail: `${area.name} (${area.postcode})` } : null;
}

const SECURED_LEAF = /^(asset\.|commercial\.vehicle|commercial\.equipment)/;
function loanStructure(f, leaf) {
  const months = f['application.term_months'], amount = f['application.loan_amount'];
  if (!has(months) && !has(amount)) return null;
  const gross = f['income.gross_annual'];
  const xTerm = has(months) ? clip((months - 36) / 48) : 0.3;
  const lvr = f['asset.lvr_pct'];
  const secured = SECURED_LEAF.test(leaf ?? '') || f['application.security'] === 'secured';
  const xLvr = secured ? (has(lvr) ? clip((lvr - 80) / 70) : 0.3) : 0;
  const xLti = has(gross) && gross > 0 && has(amount) ? clip((amount / gross - 0.2) / 0.6) : 0.3;
  const xBalloon = clip((f['application.balloon_pct'] ?? 0) / 50);
  const x = secured ? 0.3 * xTerm + 0.35 * xLvr + 0.25 * xLti + 0.1 * xBalloon : 0.45 * xTerm + 0.45 * xLti + 0.1 * xBalloon;
  return { x: clip(x), detail: `${has(months) ? `${months} months` : ''}${secured && has(lvr) ? `, LVR ${Math.round(lvr)}%` : ''}` };
}

function bankConduct(f) {
  const dis = f['bank.dishonours_90d'], gam = f['bank.gambling_pct_net_monthly'];
  if (!has(dis) && !has(gam)) return null;
  const sev = [];
  if (dis > 0) sev.push(Math.min(1, dis / 4) * 0.7);
  if (gam > 5) sev.push(clip((gam - 5) / 25));
  if (f['credit.sacc_loans_90d'] > 0) sev.push(0.4);
  return { x: combine(sev), detail: has(dis) ? `${dis} dishonours in 90 days` : 'From bank statements' };
}

// ── risk, default and the market rate ───────────────────────────────────────────────────────────────────────
export function productFamily(leafId, f = {}) {
  const id = String(leafId ?? '');
  if (id.startsWith('commercial.unsecured')) return 'commercial_unsecured';
  if (id.startsWith('commercial.equipment')) return 'commercial_equipment';
  if (id.startsWith('commercial.')) return 'commercial_vehicle';
  if (id.startsWith('asset.caravan') || id.startsWith('asset.marine') || id.startsWith('asset.motorcycle')) return 'consumer_leisure';
  if (id.startsWith('asset.')) return 'consumer_vehicle';
  if (id === 'personal.secured' || f['application.security'] === 'secured') return 'consumer_secured';
  return 'consumer_unsecured';
}

/** Risk assessment from the customer's facts (flat fact keys). Pure and deterministic. */
export function assessRisk(f, { leafId, referenceRate = 12 } = {}) {
  const svc = servicing(f, referenceRate);
  const area = svc.living.area;
  const raw = {
    credit_score: creditScore(f), adverse_credit: adverseCredit(f), servicing: servicingFactor(svc), employment: employment(f),
    income: income(f), residence: residence(f), balance_sheet: balanceSheet(f, svc.debt), applicant: applicant(f),
    location: location(area), loan_structure: loanStructure(f, leafId), bank_conduct: bankConduct(f),
  };
  const W = PARAMS.weights;
  let R = 0, confidence = 0;
  const factors = Object.entries(W).map(([id, w]) => {
    const known = raw[id] !== null && raw[id] !== undefined;
    const x = known ? raw[id].x : PARAMS.prior[id];
    R += w * x; if (known) confidence += w;
    return { id, label: PARAMS.labels[id], weight: w, x: round(x, 3), known, points: round(100 * w * x, 1),
      versusAverage: round(100 * w * (x - PARAMS.baseline[id]), 1), detail: known ? raw[id].detail : 'Not provided yet: cautious assumption' };
  });
  const grade = PARAMS.grades.find(([cut]) => R < cut)[1];
  const pd = 1 / (1 + Math.exp(-(PARAMS.pd.alpha + PARAMS.pd.beta * R)));
  const family = productFamily(leafId, f);
  const secured = /secured|vehicle|leisure|equipment/.test(family) && family !== 'consumer_unsecured' && family !== 'commercial_unsecured';
  const lvr = f['asset.lvr_pct'];
  const lgd = family === 'commercial_unsecured' ? PARAMS.lgd.commercial_unsecured : !secured ? PARAMS.lgd.unsecured
    : PARAMS.lgd.secured_base + PARAMS.lgd.secured_lvr_slope * clip(((has(lvr) ? lvr : 90) - 70) / 60);
  return { version: PRICING_MODEL_VERSION, R: round(R, 4), grade, confidence: round(confidence, 2), pd: round(pd, 4), lgd: round(lgd, 3),
    expectedLoss: round(pd * lgd, 4), family, secured, factors, servicing: svc };
}

/** Risk-based market rate for this customer and product (before any one lender's pricing). */
export function marketRate(risk, f) {
  const months = f['application.term_months'] ?? 60, amount = f['application.loan_amount'] ?? 20000;
  const base = PARAMS.base[risk.family];
  const el = PARAMS.elMultiplier * 100 * risk.expectedLoss;
  const term = PARAMS.termPremiumPerYear * Math.max(0, months / 12 - 3);
  const small = amount < PARAMS.smallLoan.below ? PARAMS.smallLoan.maxPremium * (PARAMS.smallLoan.below - amount) / PARAMS.smallLoan.below : 0;
  const balloon = (f['application.balloon_pct'] ?? 0) > PARAMS.balloonPremium.above ? PARAMS.balloonPremium.premium : 0;
  const rate = base + el + term + small + balloon;
  return { rate: round(rate), components: [
    { id: 'base', label: 'Funding, running costs and margin', pct: round(base) },
    { id: 'risk', label: `Expected credit loss (grade ${risk.grade})`, pct: round(el) },
    ...(term ? [{ id: 'term', label: 'Longer term', pct: round(term) }] : []),
    ...(small ? [{ id: 'small', label: 'Smaller loan amount', pct: round(small) }] : []),
    ...(balloon ? [{ id: 'balloon', label: 'Large balloon', pct: round(balloon) }] : []),
  ] };
}

/**
 * The customer's rate with one lender. range: the lender's published [lo, hi] for this product/grade;
 * mode: 'grid' (exact cell: the lender's own price), 'range' or 'headline'; load: the lender's own loadings.
 */
export function lenderRate(risk, market, { lo, hi, mode, segment = 'near_prime', load = 0 }) {
  if (!Number.isFinite(lo)) return null;
  if (mode === 'grid' || !Number.isFinite(hi) || hi <= lo) {
    return { rate: round(lo + load), low: round(lo + load), high: round(lo + load), u: null, basis: 'lender_grid' };
  }
  const [L, U] = PARAMS.segmentWindows[segment] ?? PARAMS.segmentWindows.near_prime;
  const u = clip((risk.R - L) / (U - L));
  const placed = lo + (hi - lo) * u;
  const rate = clip(PARAMS.lenderBlend * placed + (1 - PARAMS.lenderBlend) * market.rate, lo, hi);
  const half = (hi - lo) * (PARAMS.interval.min + PARAMS.interval.unknown * (1 - risk.confidence));
  return { rate: round(rate + load), low: round(Math.max(lo, rate - half) + load), high: round(Math.min(hi, rate + half) + load), u: round(u, 3), basis: mode };
}

/** Each factor's effect on this lender's rate, in % p.a., against an average applicant. */
export function explainRate(risk, f, range) {
  const now = lenderRate(risk, marketRate(risk, f), range)?.rate;
  if (!Number.isFinite(now)) return [];
  return risk.factors.map((k) => {
    if (!k.known) return { ...k, ratePct: 0 };
    const shift = k.weight * (k.x - PARAMS.baseline[k.id]);
    const R = risk.R - shift;
    const pd = 1 / (1 + Math.exp(-(PARAMS.pd.alpha + PARAMS.pd.beta * R)));
    const alt = { ...risk, R, expectedLoss: pd * risk.lgd };
    const then = lenderRate(alt, marketRate(alt, f), range)?.rate;
    return { ...k, ratePct: round(now - then) };
  }).sort((a, b) => Math.abs(b.ratePct) - Math.abs(a.ratePct));
}

// ── comparison rate ─────────────────────────────────────────────────────────────────────────────────────────
/**
 * Comparison rate: the nominal annual rate (monthly compounding) at which the amount the customer receives equals
 * the present value of every repayment, ongoing fee and the balloon. Upfront fees are financed (added to the loan)
 * unless paidUpfront, in which case they reduce the amount received.
 */
export function comparisonRate({ amount, rate, months, upfrontFees = 0, monthlyFee = 0, balloon = 0, paidUpfront = false }) {
  if (!(amount > 0) || !(months > 0) || !Number.isFinite(rate)) return null;
  const principal = paidUpfront ? amount : amount + upfrontFees;
  const received = paidUpfront ? amount - upfrontFees : amount;
  const pay = pmt(rate, months, principal, balloon) + monthlyFee;
  const pv = (i) => (i === 0 ? pay * months + balloon : pay * (1 - (1 + i) ** -months) / i + balloon / (1 + i) ** months);
  let lo = 0, hi = 0.1;
  while (pv(hi) > received && hi < 10) hi *= 2;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; if (pv(mid) > received) lo = mid; else hi = mid; }
  return round(((lo + hi) / 2) * 1200, 2);
}

/** ASIC benchmark comparison rate ($30,000 over 5 years for these loans) and the customer's own. */
export function comparisonRates({ rate, upfrontFees = 0, upfrontPct = 0, upfrontCap = Infinity, monthlyFee = 0, amount, months, balloonPct = 0 }) {
  const feeFor = (a) => upfrontFees + Math.min(upfrontCap, a * upfrontPct / 100);
  const benchmark = comparisonRate({ amount: 30000, rate, months: 60, upfrontFees: feeFor(30000), monthlyFee });
  const own = amount && months ? comparisonRate({ amount, rate, months, upfrontFees: feeFor(amount), monthlyFee, balloon: amount * balloonPct / 100 }) : null;
  return { benchmark, own, basis: { benchmark: '$30,000 over 5 years', own: amount && months ? `$${Math.round(amount).toLocaleString('en-AU')} over ${months} months` : null } };
}

/** One call: risk, market rate and (optionally) a lender's rate, comparison rates and the factor explanation. */
export function priceCustomer(f, { leafId, range, fees } = {}) {
  const risk = assessRisk(f, { leafId });
  const market = marketRate(risk, f);
  const lender = range ? lenderRate(risk, market, range) : null;
  const rate = lender?.rate ?? market.rate;
  const comp = comparisonRates({ rate, ...(fees ?? {}), amount: f['application.loan_amount'], months: f['application.term_months'] ?? 60, balloonPct: f['application.balloon_pct'] ?? 0 });
  return { version: PRICING_MODEL_VERSION, risk, market, lender, rate, comparison: comp, explanation: range ? explainRate(risk, f, range) : null };
}
