// Rate prediction model (rate-model-1.0). Pure functions; parameters come from schema/pricing-model.json,
// which tools/calibrate_pricing.py fits to the policy library. See "Rate prediction model" methodology doc.
//
//   CRI   = sum_k w_k * x_k                      customer risk index, 0 (best) .. 1 (worst)
//   R_eq  = x_score + sum_{k!=score} (I_k/I_score)(x_k - xbar_k)   score-equivalent risk
//   u     = clip((R_eq - L_s) / (U_s - L_s))     position inside the lender's published range (segment window s)
//   r     = r_min + (r_max - r_min) * u          predicted base rate (exact grid cell => r = cell rate)
//   r*    = r + sum(loadings)                    lender's own rate_adjustment rules (deal factors)
//   APR   = IRR(amount, payments + fees)         comparison rate, used to rank
//   P     = sigma(k * (U_s - m - R_eq)) * f^refers  approval probability (0 if any knock-out)
//   S     = a * (1 - (APR - floor)/(cap - floor)) + b * P   ranking score

const clip = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const has = (v) => v !== undefined && v !== null;
const combine = (sev) => 1 - sev.reduce((a, s) => a * (1 - clip(s)), 1); // independent severities -> one 0..1 risk

/** Factor transforms: each returns x in [0,1] (0 = lowest risk) or null when no input is known. */
export function factors(get) {
  const f = {};
  // Legacy scenario model uses only its comprehensive-score input.
  const s = get("application.credit_regime") === "commercial"
    ? get("business.director_min_score") : get("credit.equifax_comprehensive");
  f.credit_score = has(s) ? clip((900 - s) / 600) : null;

  // 2. adverse credit: 1 - prod(1 - severity)
  const adv = [];
  const ufin = get("credit.unpaid_financial_default_count"), uall = get("credit.unpaid_default_count");
  if (ufin > 0) adv.push(0.6);
  if (uall > (ufin ?? 0)) adv.push(0.3);
  if (get("credit.paid_default_count") > 0) adv.push(get("credit.months_since_last_default") > 24 ? 0.08 : 0.15);
  if (get("credit.bankruptcy_ever") === true) {
    const y = get("credit.years_since_bankruptcy") ?? 0;
    adv.push(y === 0 ? 1 : y < 2 ? 0.8 : y < 5 ? 0.5 : 0.25);
  }
  if (get("credit.part_ix") === true) adv.push(0.7);
  if (get("credit.judgement_count") > 0) adv.push(0.4);
  if (get("credit.max_rhi_12m") >= 2) adv.push(0.4); else if (get("credit.max_rhi_12m") >= 1) adv.push(0.15);
  if (get("credit.current_arrears") === true) adv.push(0.6);
  if (get("credit.debt_collection_active") === true) adv.push(0.4);
  const advKnown = ["credit.unpaid_default_count", "credit.paid_default_count", "credit.bankruptcy_ever", "credit.part_ix", "credit.max_rhi_12m"].some((k) => has(get(k)));
  f.adverse_credit = advKnown ? combine(adv) : null;

  // 3. credit depth
  const fa = get("credit.file_age_months");
  if (has(fa) || has(get("credit.is_thin_file")) || has(get("credit.active_facilities_24m"))) {
    let x = !has(fa) ? 0.2 : fa < 6 ? 0.8 : fa < 24 ? 0.4 : fa < 60 ? 0.15 : 0;
    if (get("credit.is_thin_file") === true) x = Math.max(x, 0.7);
    if (get("credit.active_facilities_24m") === 0) x = Math.max(x, 0.5);
    if (get("lender.existing_product_months") >= 12) x -= 0.1;
    f.credit_depth = clip(x);
  } else f.credit_depth = null;

  // 4. employment / business stability
  const et = get("employment.type");
  if (get("application.category") === "commercial" || (!has(et) && has(get("business.abn_months")))) {
    const abn = get("business.abn_months");
    f.employment_stability = has(abn) ? clip(1 - abn / 48 + (get("business.gst_months") === 0 ? 0.15 : 0)) : null;
  } else if (has(et)) {
    const base = { payg_full_time: 0, payg_part_time: 0.1, contract: 0.2, casual: 0.35, self_employed: 0.25, retired: 0.2, centrelink: 0.6, other: 0.5 }[et] ?? 0.5;
    const m = et === "self_employed" ? get("employment.abn_months") ?? get("employment.months_in_role") : get("employment.months_in_role");
    const t = has(m) ? Math.exp(-m / 12) : 0.5;
    f.employment_stability = clip(base + (1 - base) * 0.6 * t + (get("employment.on_probation") ? 0.1 : 0));
  } else f.employment_stability = null;

  // 5. residence / asset backing
  const ls = get("applicant.living_situation");
  if (has(ls) || has(get("applicant.is_property_owner")) || has(get("business.property_backed"))) {
    let x = { own_outright: 0, mortgage: 0.05, renting: 0.45, boarding: 0.6, living_with_parents: 0.6, living_with_family_or_friends: 0.6, other: 0.7 }[ls] ?? 0.45;
    if (get("applicant.is_property_owner") === true || get("business.property_backed") === true) x = Math.min(x, 0.05);
    if (get("applicant.savings_evidenced") === true) x -= 0.1;
    const mo = get("applicant.months_at_address");
    if (has(mo)) x += mo < 6 ? 0.15 : mo < 24 ? 0.05 : 0;
    f.residence_security = clip(x);
  } else f.residence_security = null;

  // 6. income quality
  const cs = get("income.centrelink_share_pct");
  f.income_quality = has(cs) ? clip((cs / 100) * 0.9 + (get("income.supplementary_share_pct") ?? 0) / 400) : null;

  // 7. servicing capacity
  const dsr = get("servicing.commitments_to_net_monthly_pct") ?? get("servicing.repayment_to_net_monthly_pct");
  const sur = get("servicing.net_surplus_monthly");
  f.servicing_capacity = has(sur) && sur < 0 ? 1 : has(dsr) ? clip((dsr - 10) / 30) : null;

  // 8. bank conduct
  const bk = [];
  const dis = get("bank.dishonours_90d"), gam = get("bank.gambling_pct_net_monthly");
  if (dis > 0) bk.push(Math.min(1, dis / 4) * 0.7);
  if (gam > 5) bk.push(clip((gam - 5) / 25));
  if (get("credit.sacc_loans_90d") > 0) bk.push(0.4);
  if (get("credit.active_payday_loans") > 0) bk.push(0.5);
  f.bank_conduct = has(dis) || has(gam) ? combine(bk) : null;

  // 9. equity (deposit / LVR)
  const lvr = get("asset.lvr_pct"), dep = get("application.deposit_pct");
  f.equity = has(lvr) ? clip((lvr - 80) / 70) : has(dep) ? clip(0.6 - dep / 33) : null;
  return f;
}

/** Customer risk index. Unknown factors are imputed at `impute` and lower the confidence. */
export function cri(get, model) {
  const x = factors(get), w = model.cri_weights;
  let v = 0, known = 0;
  const impute = model.impute ?? 0.35;
  for (const [k, wk] of Object.entries(w)) {
    if (x[k] === null || x[k] === undefined) v += wk * impute;
    else { v += wk * x[k]; known += wk; }
  }
  const out = { cri: v, confidence: known, factors: x };
  out.req = scoreEquivalentRisk(out, model);
  return out;
}

/**
 * Score-equivalent risk: the credit-score risk x_s plus every other factor converted into score units by its
 * market price impact, relative to an average applicant:  R_eq = x_s + sum_{k != s} (I_k / I_s) * (x_k - xbar_k).
 * Segment windows are fitted in the same units (tools/calibrate_pricing.py).
 */
export function scoreEquivalentRisk(risk, model) {
  const I = model.factor_impact_pct, xb = model.factor_baseline_x, x = risk.factors;
  let r = x.credit_score ?? xb.credit_score;
  for (const k of Object.keys(I)) {
    if (k === "credit_score" || x[k] === null || x[k] === undefined) continue;
    r += (I[k] / I.credit_score) * (x[k] - xb[k]);
  }
  return r;
}

/** Where the customer sits inside a lender's range, given the product's (or grade's) market segment. */
export function position(req, segment, model) {
  const [L, U] = model.segment_windows[segment] ?? [0, 1];
  return clip((req - L) / (U - L));
}

/** Monthly repayment, reducing balance. */
export function pmt(rate, n, pv) {
  const i = rate / 1200;
  return i === 0 ? pv / n : (pv * i) / (1 - (1 + i) ** -n);
}

/** Comparison rate: annual rate i such that amount = sum((pmt + monthly fee) / (1 + i/12)^t), fees capitalised. */
export function comparisonRate(rate, n, amount, upfrontFee = 0, monthlyFee = 0) {
  const pay = pmt(rate, n, amount + upfrontFee) + monthlyFee;
  let i = rate / 1200 + 0.001;
  for (let k = 0; k < 60; k++) {
    const f = (1 - (1 + i) ** -n) / i;
    const g = pay * f - amount;
    const df = pay * ((n * (1 + i) ** (-n - 1)) / i - f / i);
    const step = g / df;
    i -= step;
    if (Math.abs(step) < 1e-10) break;
  }
  return i * 1200;
}

/** Simple-interest annual rate (e.g. Banjo) -> equivalent reducing-balance rate. */
export function simpleToReducing(simpleAnnual, n, amount) {
  const pay = (amount * (1 + (simpleAnnual / 100) * (n / 12))) / n;
  return solveRateForPayment(pay, n, amount);
}
function solveRateForPayment(pay, n, amount) {
  let lo = 0, hi = 200;
  for (let k = 0; k < 100; k++) { const mid = (lo + hi) / 2; if (pmt(mid, n, amount) > pay) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}

/** Fees that go into the comparison rate. */
export function feesFor(p, get, tier) {
  const fe = p.fees ?? {}, amt = get("application.loan_amount") ?? 0;
  const e = fe.establishment ?? {};
  const one = (x) => x.amount ?? (has(x.min) && has(x.max) ? (x.min + x.max) / 2 : x.max ?? x.min ?? (has(x.pct_max) ? Math.min((x.pct_max / 100) * amt, x.cap ?? Infinity) : 0));
  let up = 0;
  if (e.model === "by_sale_type") up = one(e.schedule?.find((s) => s.sale_type === get("application.sale_type")) ?? e.schedule?.[0] ?? {});
  else if (e.model === "by_tier") up = one(e.schedule?.find((s) => s.tier_id === tier) ?? e.schedule?.[0] ?? {});
  else if (e.model && e.model !== "none") up = one(e);
  if (has(fe.application)) up += fe.application;
  const monthly = fe.monthly ?? fe.account_keeping_monthly;
  return { upfront: up || 0, monthly: monthly ?? 0, known: Boolean(up) || has(monthly) };
}

/**
 * Predict the customer's rate for one assessed lender product.
 * cell: matched rate cell (or undefined); load: sum of the lender's rate_adjustment rules that fired.
 */
export function predict({ p, cell, load, tier, knock, refer, get, model, risk, extraUpfront = 0 }) {
  const tierSeg = p.pricing?.tiers?.find((t) => t.tier_id === tier)?.market_segment;
  const seg = tierSeg ?? p.market_segment ?? "near_prime";
  let u = position(risk.req, seg, model);
  let lo, hi, mode;
  if (cell && has(cell.rate)) { lo = hi = cell.rate; mode = "grid"; }
  else if (cell && has(cell.rate_min) && !has(cell.rate_max)) {
    // Published starting rate only ("from"): the spread above it is the peers' median (pricing-model.json from_spread_pct)
    const fs = model.from_spread_pct ?? {};
    lo = cell.rate_min; hi = lo + (fs[`${p.credit_regime}:${p.market_segment}`] ?? fs[p.market_segment] ?? 5); mode = "headline";
  }
  else if (cell && has(cell.rate_min)) { lo = cell.rate_min; hi = cell.rate_max; mode = p.pricing?.method === "quote_tool_only" ? "headline" : "range"; }
  else if (has(p.pricing?.headline_rate_from)) { lo = p.pricing.headline_rate_from; hi = p.pricing.headline_rate_to ?? lo; mode = "headline"; }
  else return null;
  // "from" pricing with lender tiers: the floor is the best tier's price, so the lender's own grade moves the
  // customer up the imputed spread (tiers listed best first); averaged with the risk position.
  const fromOnly = cell && !has(cell.rate) && has(cell.rate_min) && !has(cell.rate_max);
  const tiers = p.pricing?.tiers ?? [];
  if (fromOnly && tier && tiers.length > 1) {
    const ti = tiers.findIndex((t) => t.tier_id === tier);
    if (ti >= 0) u = 0.5 * u + 0.5 * (ti / (tiers.length - 1));
  }
  let base = lo + (hi - lo) * u;
  const n = get("application.term_months") ?? 60, amount = get("application.loan_amount") ?? 20000;
  if (p.pricing?.rate_convention === "simple_annual") base = simpleToReducing(base, n, amount);
  const rate = base + load;
  const band = mode === "grid" ? 0 : (hi - lo) * (model.interval_share?.[mode] ?? 0.15);
  let fees = feesFor(p, get, tier);
  if (!fees.known) fees = { ...model.default_fees, known: false };   // lender publishes no fees: market median
  if (extraUpfront) fees = { ...fees, upfront: fees.upfront + extraUpfront, broker: extraUpfront }; // broker fee financed into the loan
  const apr = comparisonRate(rate, n, amount, fees.upfront, fees.monthly);
  const aprRank = comparisonRate(rate + band, n, amount, fees.upfront, fees.monthly); // rank on the rate we can stand behind
  const a = model.approval;
  const [L, U] = model.segment_windows[seg] ?? [0, 1];
  let prob = knock.length ? 0 : (1 / (1 + Math.exp(-a.steepness * (U - a.margin - risk.req)))) * a.refer_factor ** refer.length;
  if (mode === "grid" && !knock.length) prob = Math.max(prob, 0.5 * a.refer_factor ** refer.length); // lender's own rules placed the customer in a priced grade
  const r = model.ranking;
  const score = knock.length ? 0 : r.rate_weight * clip(1 - (aprRank - r.apr_floor) / (r.apr_cap - r.apr_floor)) + r.approval_weight * prob;
  return { rate, low: fromOnly ? Math.max(lo + load, rate - band) : rate - band, high: rate + band, apr, prob, score, mode, u, seg, basis: p.pricing?.rate_basis, fees,
    lo, hi, load, simple: p.pricing?.rate_convention === "simple_annual" };
}
