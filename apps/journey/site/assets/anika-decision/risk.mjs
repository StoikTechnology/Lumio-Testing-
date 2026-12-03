// Universal credit risk engine (5Cs) and risk-based buffers.
//
// Anika scores the applicant once on a universal 5Cs scale, then the pack's pricing model gives an
// independent market risk view that Anika uses as a second opinion in the confidence score.
//
//   Character   credit file conduct and bank account conduct
//   Capacity    serviceability at the best lender: NSR, surplus income, debt to income
//   Capital     deposit, home ownership, stability at address
//   Collateral  security, LVR, asset age, balloon
//   Conditions  tenure in job or business, residency, term vs asset life, economy, purpose
import { has, clamp, round } from "./util.mjs";
import { incomeVerified, selfEmployed, variableShare } from "./facts.mjs";

export const REASON_TEXT = {
  bureau_score: "Low credit score", no_unpaid_defaults: "Unpaid default on file", no_paid_defaults: "Paid default on file",
  no_judgements: "Court judgement or action on file", low_enquiries: "High recent credit enquiries",
  clean_repayments: "Missed repayments in the last 12 months", file_depth: "Thin credit file", no_dishonours: "Dishonoured payments",
  no_overdrawn: "Account often overdrawn", low_gambling: "Gambling spend", low_bnpl: "Heavy buy now pay later use",
  nsr: "Tight serviceability (NSR)", umi_ratio: "Low surplus income after commitments", dti: "High debt to income",
  deposit: "Little or no deposit", home_owner: "Not a home owner", address: "Short time at address", secured: "Unsecured loan",
  lvr: "High loan to value", asset_age: "Older asset", no_balloon: "Large balloon", tenure: "Short time in job or business",
  residency: "Temporary visa", term_vs_asset: "Term runs late into the asset's life", macro: "Economic stress conditions",
  purpose: "Non-standard loan purpose",
};

export function bureauScore(D, f) {
  const scale = D.fiveCs.bureau_scale;
  const pick = [
    ["credit.equifax_comprehensive", "equifax_comprehensive"], ["credit.equifax_one_score", "equifax_comprehensive"],
    ["business.director_min_score", "equifax_comprehensive"], ["credit.equifax_consumer_only", "equifax_consumer_only"],
    ["credit.illion_score", "illion"], ["credit.experian_score", "experian"],
  ].find(([k]) => has(f[k]));
  if (!pick) return null;
  const [lo, hi] = scale[pick[1]];
  return { fact: pick[0], value: f[pick[0]], scaled: clamp((f[pick[0]] - lo) / (hi - lo)) };
}

export function fiveCWeights(D, c) {
  const w = { ...D.fiveCs.weights[c.applicantType] };
  if (c.security === "unsecured") for (const [k, d] of Object.entries(D.fiveCs.unsecured_shift)) w[k] += d;
  const total = Object.values(w).reduce((s, v) => s + v, 0);
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v / total]));
}

/** Normalised features, 1.0 = lowest risk. Same names as the Python prototype's trainer. */
export function featureVector(D, c, aff, macroStress) {
  const f = c.f, F = {};
  const b = bureauScore(D, f);
  F.bureau_score = b ? b.scaled : 0.3;
  F.no_unpaid_defaults = (f["credit.unpaid_default_count"] ?? 0) > 0 ? 0 : 1;
  F.no_paid_defaults = (f["credit.paid_default_count"] ?? 0) > 0 ? 0 : 1;
  F.no_judgements = (f["credit.judgement_count"] ?? 0) + (f["credit.court_action_count"] ?? 0) > 0 ? 0 : 1;
  F.low_enquiries = has(f["credit.enquiries_6m"]) ? clamp(1 - f["credit.enquiries_6m"] / 8) : 0.5;
  const rhi = Math.max(f["credit.max_rhi_12m"] ?? 0, f["credit.max_rhi_current"] ?? 0);
  F.clean_repayments = has(f["credit.max_rhi_12m"]) || has(f["credit.max_rhi_current"]) ? clamp(1 - rhi / 4) : 0.5;
  F.file_depth = has(f["credit.file_age_months"]) ? clamp(f["credit.file_age_months"] / 120) : c.applicantType === "commercial" ? 0.6 : 0;

  const bankKnown = !!c.bs || has(f["bank.dishonours_90d"]) || has(f["bank.gambling_pct_net_monthly"]);
  if (bankKnown) {
    F.no_dishonours = clamp(1 - (c.bs?.dishonours_90d ?? f["bank.dishonours_90d"] ?? 0) / 4);
    F.no_overdrawn = clamp(1 - (c.bs?.overdrawn_days_90d ?? 0) / 20);
    F.low_gambling = clamp(1 - (f["bank.gambling_pct_net_monthly"] ?? 0) / 10);
    F.low_bnpl = c.bs ? clamp(1 - (c.bs.bnpl_monthly ?? 0) / Math.max(c.bs.verified_monthly_income ?? 1, 1) / 0.1) : 0.7;
  } else Object.assign(F, { no_dishonours: 0.7, no_overdrawn: 0.7, low_gambling: 0.7, low_bnpl: 0.7 });

  if (aff && aff.nsr !== null && aff.nsr !== undefined) {
    F.nsr = clamp((aff.nsr - 0.9) / 0.8);
    F.umi_ratio = aff.netMonthlyIncome ? clamp(aff.umi / Math.max(aff.netMonthlyIncome, 1) / 0.3 + 0.5) : 0.5;
    F.dti = aff.dti === null || aff.dti === undefined ? 0.6 : clamp(1 - aff.dti / 6);
  } else if (aff && aff.status === "declaration") Object.assign(F, { nsr: 0.6, umi_ratio: 0.6, dti: 0.6 });
  else Object.assign(F, { nsr: 0, umi_ratio: 0, dti: 0 });

  F.deposit = c.value ? clamp((f["application.deposit_amount"] ?? 0) / c.value / 0.2) : 0;
  F.home_owner = f["applicant.is_property_owner"] || ["mortgage", "own_outright"].includes(f["applicant.living_situation"])
    || f["business.property_backed"] || f["business.director_homeowner"] ? 1 : 0;
  F.address = has(f["applicant.months_at_address"]) ? clamp(f["applicant.months_at_address"] / 36)
    : c.applicantType === "commercial" && has(f["business.abn_months"]) ? clamp(f["business.abn_months"] / 36) : 0.3;

  const secured = c.security === "secured";
  const age = f["asset.age_at_start_years"] ?? 0;
  F.secured = secured ? 1 : 0;
  F.lvr = secured && has(f["asset.lvr_pct"]) ? clamp((130 - f["asset.lvr_pct"]) / 60) : 0;
  F.asset_age = secured ? clamp(1 - age / 15) : 0;
  F.no_balloon = clamp(1 - (f["application.balloon_pct"] ?? 0) / 40);

  let tenure = c.applicantType === "commercial" ? f["business.abn_months"] ?? f["employment.abn_months"] : f["employment.months_in_role"];
  if (selfEmployed(c) && has(f["employment.abn_months"])) tenure = f["employment.abn_months"];
  F.tenure = has(tenure) ? clamp(tenure / 36) * (f["employment.on_probation"] ? 0.5 : 1) * (f["employment.type"] === "casual" ? 0.8 : 1) : 0.3;
  F.residency = ["au_citizen", "permanent_resident", "nz_citizen"].includes(f["applicant.residency_status"]) || c.applicantType === "commercial" && !has(f["applicant.residency_status"]) ? 1 : 0.5;
  F.term_vs_asset = secured ? clamp(1 - (age + (c.term ?? 60) / 12 - 10) / 10) : 1;
  F.macro = macroStress ? 0.5 : 1;
  const purposes = f["application.purposes"] ?? [];
  F.purpose = purposes.some((p) => ["vehicle_purchase", "plant_equipment", "business"].includes(p)) ? 1 : purposes.includes("debt_consolidation") ? 0.8 : 0.7;
  return F;
}

export function gradeFor(D, pd) {
  for (const [g, upper] of D.fiveCs.grade_bands) if (pd < upper) return g;
  return "E";
}

export function score5Cs(D, c, aff, macroStress) {
  const feats = featureVector(D, c, aff, macroStress);
  const weights = fiveCWeights(D, c);
  const factors = Object.fromEntries(Object.entries(D.fiveCs.features).map(([name, parts]) =>
    [name, Object.entries(parts).reduce((s, [k, w]) => s + feats[k] * w, 0)]));
  const score = 1000 * Object.keys(weights).reduce((s, k) => s + factors[k] * weights[k], 0);
  const { intercept, slope } = D.fiveCs.pd_calibration;
  let pd = 1 / (1 + Math.exp(-(intercept + slope * score)));
  const shortfall = [];
  for (const [fname, parts] of Object.entries(D.fiveCs.features)) {
    for (const [k, w] of Object.entries(parts)) {
      const gap = (1 - feats[k]) * w * weights[fname];
      if (feats[k] < 0.6 && gap > 0.01) shortfall.push([gap, REASON_TEXT[k]]);
    }
  }
  const reasons = shortfall.sort((a, b) => b[0] - a[0]).slice(0, 5).map((x) => x[1]);
  if (c.f["credit.bankruptcy_ever"] || c.f["credit.part_ix"] || c.ev.creditFile?.fraud_flag) {
    pd = Math.max(pd, 0.12);
    reasons.unshift("Bankruptcy, Part IX or fraud flag on file");
  }
  return {
    version: D.fiveCs.version, score: round(score, 1), pd: round(pd, 4), grade: gradeFor(D, pd),
    weights: Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, round(v, 3)])),
    factors: Object.fromEntries(Object.entries(factors).map(([k, v]) => [k, round(v, 3)])),
    features: Object.fromEntries(Object.entries(feats).map(([k, v]) => [k, round(v, 3)])), reasons,
  };
}

/** Risk-based buffers, each capped at the configured cap (3%) for secured and unsecured products. */
export function computeBuffers(D, c, hem, grade) {
  const cfg = D.buffers, cap = cfg.cap_pct, sec = c.security === "unsecured" ? "unsecured" : "secured";
  const basis = [];
  let rate = cfg.rate.base_pct[sec] + cfg.rate.grade_adj_pct[grade];
  basis.push(`Rate: ${sec} base ${cfg.rate.base_pct[sec]}% ${cfg.rate.grade_adj_pct[grade] >= 0 ? "+" : ""}${cfg.rate.grade_adj_pct[grade]}% for grade ${grade}`);
  if (hem.macroStress) { rate += hem.macroRateBufferPct; basis.push(`Rate: macro stress +${hem.macroRateBufferPct}%`); }
  rate = Math.max(cfg.rate.min_pct, rate);
  let hemBuf = cfg.hem.grade_pct[grade] + (sec === "unsecured" ? cfg.hem.unsecured_add_pct : 0) + (hem.macroStress ? cfg.hem.macro_stress_add_pct : 0);
  if (hemBuf) basis.push(`HEM: +${hemBuf}% for grade ${grade}${sec === "unsecured" ? ", unsecured" : ""}`);
  let inc = 0;
  if (!incomeVerified(c)) { inc += cfg.income.unverified_add_pct; basis.push("Income: not yet verified"); }
  if (variableShare(c) > 0.3) { inc += cfg.income.variable_share_over_30pct_add_pct; basis.push("Income: over 30% variable"); }
  if (selfEmployed(c)) { inc += cfg.income.self_employed_add_pct; basis.push("Income: self employed"); }
  if (c.bs && c.bs.salary_regular === false) { inc += cfg.income.irregular_salary_add_pct; basis.push("Income: irregular deposits"); }
  const capped = [["rate", rate], ["HEM", hemBuf], ["income", inc]].filter(([, v]) => v > cap).map(([n]) => n);
  if (capped.length) basis.push(`Capped at ${cap}%: ${capped.join(", ")}`);
  return { rate_buffer_pct: round(Math.min(rate, cap)), hem_buffer_pct: round(Math.min(hemBuf, cap)), income_buffer_pct: round(Math.min(inc, cap)), cap_pct: cap, basis };
}

export const maxBuffers = (D) => ({ rate_buffer_pct: D.buffers.cap_pct, hem_buffer_pct: D.buffers.cap_pct, income_buffer_pct: D.buffers.cap_pct, cap_pct: D.buffers.cap_pct, basis: ["First pass at the cap"] });
