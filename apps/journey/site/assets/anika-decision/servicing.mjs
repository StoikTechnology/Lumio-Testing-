// Affordability engine over each lender's own servicing policy from the developer pack.
//
// For every lender product the pack keeps in play, Anika tests: shaded after-tax income (less the
// income buffer), living costs = max(declared, observed, HEM + HEM buffer, lender benchmark),
// housing = max(declared, lender minimum), existing commitments (cards at a % of limit, BNPL from
// statements), and the new repayment at the pack's indicative rate plus Anika's rate buffer.
// Lender ratio limits and minimum surplus rules are applied where the policy states them.
import { has, evalWhen, repayment, round } from "./util.mjs";
import { incomeStreams, liabilities, UNTAXED_INCOME } from "./facts.mjs";

const DEFAULT_SHADING = { overtime: 80, bonus: 80, commission: 80, rental: 80, investment: 80 };

export function personalTax(annual, tax) {
  let owed = 0;
  for (const b of [...tax.brackets].reverse()) {
    if (annual > b.threshold) { owed = b.base + (annual - b.threshold) * b.rate; break; }
  }
  return owed + annual * tax.medicare_levy;
}

/** Net monthly income after shading and tax, taxed per earner. */
export function netMonthlyIncome(D, c, shading = {}) {
  const byEarner = {};
  let untaxed = 0;
  for (const s of incomeStreams(c)) {
    const pct = shading[s.type] ?? DEFAULT_SHADING[s.type] ?? 100;
    const amt = (s.annual * pct) / 100;
    if (UNTAXED_INCOME.has(s.type)) untaxed += amt;
    else byEarner[s.earner] = (byEarner[s.earner] ?? 0) + amt;
  }
  let net = untaxed;
  for (const g of Object.values(byEarner)) net += g - personalTax(g, D.tax);
  const computed = net / 12;
  const declared = c.f["income.net_monthly"];
  // Use the lower of declared and computed net when both exist (conservative).
  return has(declared) && declared > 0 ? Math.min(declared, computed || declared) : computed;
}

function shadingFor(product) {
  const out = {};
  for (const s of product?.income?.shading ?? []) out[s.income_type] = s.pct;
  return out;
}

/** The servicing rules one lender product states, resolved against the applicant's facts. */
export function lenderServicing(D, product, c) {
  const s = product?.servicing ?? {};
  const f = { ...c.f, "applicant.dependants": c.dependants };
  const apps = c.couple ? 2 : 1;
  const applies = (x) => evalWhen(x.when, f) === true;
  const plain = (x) => !x.when;

  const bm = (s.living_expense_benchmarks ?? []).filter((b) => (b.applicants ?? 1) === apps && (plain(b) || applies(b)));
  const benchmark = bm.length ? Math.max(...bm.map((b) => b.amount_monthly + (b.per_dependant_monthly ?? 0) * c.dependants)) : null;

  const situation = c.f["applicant.living_situation"];
  const hs = (s.min_housing_expense_monthly ?? []).filter((h) => !h.living_situations || h.living_situations.includes(situation));
  const minHousing = hs.length ? Math.max(...hs.map((h) => h.amount)) : 0;

  // Minimum surplus: the highest applicable amount (conservative where a policy lists alternatives).
  const surplus = (s.min_surplus_monthly ?? []).filter((x) => plain(x) || applies(x));
  const minSurplusFinal = Math.max(0, ...surplus.map((x) => x.amount));

  const ratios = (s.ratio_limits ?? []).filter((r) => plain(r) || applies(r));
  return {
    benchmark, minHousing, minSurplus: minSurplusFinal, ratios,
    cardPct: s.credit_card_repayment_pct_of_limit ?? D.policy.servicing_defaults.credit_card_pct_of_limit,
    shading: shadingFor(product),
    statesBenchmark: benchmark !== null, declaredOnly: s.living_expenses_basis === "declared_only",
  };
}

export function commitments(c, cardPct) {
  const { items, undisclosed } = liabilities(c);
  let total = 0, mortgage = 0, bnplDeclared = 0;
  for (const l of items) {
    const rep = l.repayment_monthly ?? l.monthly_repayment ?? 0;
    if (l.type === "credit_card") total += Math.max(((l.limit ?? 0) * cardPct) / 100, rep);
    else if (l.type === "bnpl") bnplDeclared += rep;
    else if (l.type === "mortgage") { mortgage += rep; total += rep; }
    else total += rep;
  }
  total += Math.max(bnplDeclared, c.bs?.bnpl_monthly ?? 0);
  const balances = items.reduce((s, l) => s + (l.type === "credit_card" ? l.limit ?? 0 : l.balance ?? 0), 0);
  return { total, mortgage, balances, undisclosed, items };
}

/** The rate Anika tests repayments at for one lender row from the pack. */
export function lenderRate(row, product) {
  const p = row.pricing ?? {};
  if (has(p.rate)) return { rate: p.rate, basis: p.method };
  if (p.interval?.[1]) return { rate: p.interval[1], basis: "top of indicative range" };
  if (has(product?.pricing?.headline_rate_to)) return { rate: product.pricing.headline_rate_to, basis: "lender's highest published rate" };
  return { rate: 18, basis: "no published rate: Anika fallback 18%" };
}

/**
 * Assess one lender. buffers = { rate_buffer_pct, hem_buffer_pct, income_buffer_pct }.
 * Returns pass / marginal / fail / declaration (commercial low doc with no financials).
 */
export function assess(D, c, row, product, living, buffers) {
  const svcDefaults = D.policy.servicing_defaults;
  const ls = lenderServicing(D, product, c);
  const { rate, basis: rateBasis } = lenderRate(row, product);
  const assessRate = rate + buffers.rate_buffer_pct;
  const financedFees = (row.pricing?.fees ?? []).filter((x) => x.timing === "financed").reduce((s, x) => s + x.amount, 0);
  const principal = (c.amount ?? 0) + financedFees;
  const balloon = ((c.f["application.balloon_pct"] ?? 0) / 100) * (c.value ?? 0);
  const newRep = repayment(principal, assessRate, c.term ?? 60, balloon);
  const com = commitments(c, ls.cardPct);
  const gross = incomeStreams(c).reduce((s, x) => s + x.annual, 0);

  // Commercial applicants without personal income: business cash flow cover (DSCR) or low doc declaration.
  if (c.applicantType === "commercial" && gross <= 0) {
    const profit = c.ev.business?.net_profit_annual
      ?? (has(c.f["business.annual_turnover"]) ? (c.f["business.annual_turnover"] * svcDefaults.commercial_cash_margin_pct) / 100 : null);
    if (profit === null) {
      const lowDoc = ["low_doc", "no_doc", "easy_doc"].includes(c.f["business.doc_level"]);
      return { lenderId: row.lenderId, productId: row.productId, basis: "declaration", status: lowDoc ? "declaration" : "unknown",
        assessmentRatePct: round(assessRate), productRatePct: rate, rateBasis, newRepayment: round(newRep), existingCommitments: round(com.total),
        nsr: null, umi: null, dti: null, dscr: null, netMonthlyIncome: null, livingUsed: null, livingBasis: null, housingUsed: null,
        checks: [lowDoc ? "Low doc: serviceability by signed declaration; no financials to test" : "No business financials or income to test"], undisclosed: com.undisclosed };
    }
    const monthlyCash = (profit * (1 - D.tax.company_tax_rate) * (1 - buffers.income_buffer_pct / 100)) / 12;
    const dscr = monthlyCash / Math.max(newRep + com.total, 1e-6);
    const status = dscr >= 1.25 ? "pass" : dscr >= 1.0 ? "marginal" : "fail";
    return { lenderId: row.lenderId, productId: row.productId, basis: "business_cash_flow", status, assessmentRatePct: round(assessRate), productRatePct: rate, rateBasis,
      newRepayment: round(newRep), existingCommitments: round(com.total), netMonthlyIncome: round(monthlyCash), dscr: round(dscr, 2), nsr: round(dscr, 3),
      umi: round(monthlyCash - newRep - com.total), dti: null, livingUsed: null, livingBasis: null, housingUsed: null,
      checks: [`DSCR ${round(dscr, 2)} on ${c.ev.business?.net_profit_annual ? "declared net profit" : `turnover at a ${svcDefaults.commercial_cash_margin_pct}% cash margin (PLACEHOLDER)`}`],
      undisclosed: com.undisclosed };
  }

  // 1. income
  let net = netMonthlyIncome(D, c, ls.shading);
  if (c.bs?.verified_monthly_income && c.bs.verified_monthly_income < net) net = c.bs.verified_monthly_income;
  net *= 1 - buffers.income_buffer_pct / 100;

  // 2. living costs (the spending model is NOT an input here; see living.mjs)
  const options = { declared: c.f["expenses.declared_monthly"] ?? 0, hem: living.hem.indexed * (1 + buffers.hem_buffer_pct / 100) };
  const observed = c.bs?.observed_monthly_expenses ?? c.f["expenses.observed_monthly"];
  if (has(observed)) options.bank_statements = observed;
  if (ls.benchmark) options.lender_benchmark = ls.benchmark;
  const [livingBasis, livingUsed] = Object.entries(options).sort((a, b) => b[1] - a[1])[0];

  // 3. housing (a declared mortgage repayment counted in liabilities is not double counted)
  const housingDeclared = com.mortgage > 0 ? 0 : c.f["expenses.housing_monthly"] ?? 0;
  const housingUsed = Math.max(housingDeclared, com.mortgage > 0 ? 0 : ls.minHousing);

  const umi = net - livingUsed - housingUsed - com.total - newRep;
  const nsr = (net - livingUsed - housingUsed) / Math.max(com.total + newRep, 1e-6);
  const dti = (principal + com.balances) / Math.max(gross, 1);
  const checks = [];
  let ratioFail = false;
  for (const r of ls.ratios) {
    let v = null;
    if (r.ratio === "repayment_to_net_monthly_income") v = (100 * newRep) / net;
    if (r.ratio === "total_debt_repayments_to_net_monthly_income_excl_mortgage") v = (100 * (newRep + com.total - com.mortgage)) / net;
    if (v === null) { checks.push(`${r.ratio.replace(/_/g, " ")} ${r.max_pct}% (${r.severity ?? "rule"}): not tested`); continue; }
    const ok = v <= r.max_pct;
    if (!ok && r.severity !== "guidance") ratioFail = true;
    checks.push(`${r.ratio.replace(/_/g, " ")} ${round(v, 1)}% vs max ${r.max_pct}%${ok ? "" : " (over)"}`);
  }
  if (ls.minSurplus) checks.push(`Lender minimum surplus $${round(ls.minSurplus, 0)}/month`);

  const minNsr = D.policy.servicing_defaults.min_nsr;
  let status;
  if (dti > D.policy.servicing_defaults.max_dti || ratioFail || umi < ls.minSurplus) status = umi >= 0 && !ratioFail && dti <= D.policy.servicing_defaults.max_dti ? "marginal" : "fail";
  else if (nsr >= minNsr) status = "pass";
  else if (nsr >= 1.0) status = "marginal";
  else status = "fail";

  return {
    lenderId: row.lenderId, productId: row.productId, basis: "personal", status,
    netMonthlyIncome: round(net), livingUsed: round(livingUsed), livingBasis, livingOptions: Object.fromEntries(Object.entries(options).map(([k, v]) => [k, round(v)])),
    housingUsed: round(housingUsed), existingCommitments: round(com.total), newRepayment: round(newRep),
    productRatePct: rate, rateBasis, assessmentRatePct: round(assessRate), umi: round(umi), nsr: round(nsr, 3), dti: round(dti, 2), dscr: null,
    minNsr, minSurplus: ls.minSurplus, checks, undisclosed: com.undisclosed,
  };
}
