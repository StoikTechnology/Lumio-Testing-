// Everything the customer has entered so far, as Anika's pricing facts, so Anika Live re-prices on every answer.
//
// The lender match needs the loan, the asset and a few eligibility answers (AnikaRecommendations.recommendationFacts).
// The risk-based pricing model (anika-pricing-2.1, agent/risk-pricing.mjs) prices 11 factors, and most of them come
// from later screens: age and residency, household and postcode, living situation and time at the address, time in
// the job, income mix and take-home pay, living costs and rent, debts and card limits, assets, the credit score and
// bank conduct. This module maps each of those answers to the fact the model reads. A fact is only sent once the
// customer has answered it, so a blank answer never moves the rate.
//
// The same mapping runs in the API (services/api/app/engine/applicant_profile.py builds the profile these come from).

import { hemPrediction } from "./ExpensesHem.js";

const num = value => {
  if (value == null || String(value).trim() === "") return null;
  const n = Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const whole = value => (Number.isFinite(value) ? Math.round(value) : null);
const months = entry => {
  if (!entry || (entry.years === "" || entry.years == null) && (entry.months === "" || entry.months == null)) return null;
  return Math.max(0, Math.trunc(num(entry.years) ?? 0)) * 12 + Math.min(11, Math.max(0, Math.trunc(num(entry.months) ?? 0)));
};
const PERIODS = { weekly: 52, fortnightly: 26, monthly: 12, quarterly: 4, annually: 1, annual: 1, yearly: 1 };
const RENT_PERIODS = { weekly: 52, fortnightly: 26, monthly: 12 };

const LIVING = {
  owner: "own_outright", mortgage: "mortgage", "rent---agent": "renting", "rent---private": "renting",
  boarding: "boarding", family: "living_with_family_or_friends", parents: "living_with_parents", other: "other",
};
const RELATIONSHIP = { single: "single", married: "married", defacto: "de_facto", "de-facto": "de_facto", separated: "separated",
  divorced: "separated", widowed: "widowed" };
// Government payments, for the share of income from Centrelink.
const GOVERNMENT = new Set(["pension", "family"]);
// Child support and family payments aren't taxed.
const TAX_FREE = new Set(["family", "child"]);
// Bank statement findings, from the bank connection (or the assessor's what-if in the console).
const CONDUCT = { clean: { "bank.dishonours_90d": 0, "bank.gambling_pct_net_monthly": 0 },
  dishonours: { "bank.dishonours_90d": 3, "bank.gambling_pct_net_monthly": 0 },
  gambling: { "bank.dishonours_90d": 0, "bank.gambling_pct_net_monthly": 18 } };

/** Resident income tax for 2025–26 (ATO rates) plus the 2% Medicare levy, for take-home pay. */
export function incomeTax(taxable) {
  const t = Math.max(0, taxable);
  const tax = t <= 18200 ? 0 : t <= 45000 ? (t - 18200) * 0.16 : t <= 135000 ? 4288 + (t - 45000) * 0.30
    : t <= 190000 ? 31288 + (t - 135000) * 0.37 : 51638 + (t - 190000) * 0.45;
  return tax + (t > 27222 ? t * 0.02 : 0);
}

function ageOn(dob, now) {
  if (!dob) return null;
  const d = dob instanceof Date ? dob : new Date(String(dob).length === 10 ? `${dob}T00:00:00` : dob);
  if (Number.isNaN(d.getTime())) return null;
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age -= 1;
  return age >= 16 && age <= 100 ? age : null;
}

function postcodeOf(address) {
  const fromParts = String(address?.parts?.postcode ?? "").replace(/\D/g, "");
  if (fromParts.length === 4) return fromParts;
  const all = String(address?.address ?? "").match(/\b\d{4}\b/g);
  return all ? all.at(-1) : null;
}

/** The debts the customer listed, as the model's liabilities list (home loans included, for servicing). */
function liabilityList(state) {
  const out = [];
  for (const link of Object.values(state.realEstateLinks ?? {})) {
    if (!link) continue;
    const balance = num(link.currentBalance), monthly = num(link.monthlyRepayment);
    if (balance || monthly) out.push({ type: "home_loan", lender: link.lender || null, limit: 0, balance: balance ?? 0, repayment_monthly: monthly ?? 0, joint: false });
  }
  for (const [category, group] of Object.entries(state.assetsData ?? {})) {
    if (category === "realestate" || !state.assets?.[category]) continue;
    for (const item of Object.values(group?.items ?? {})) {
      if (!item?.financeEnabled) continue;
      const balance = num(item.currentBalance), monthly = num(item.monthlyRepayment);
      if (balance || monthly) out.push({ type: category === "vehicles" ? "vehicle_loan" : "other", lender: item.lender || null, limit: 0,
        balance: balance ?? 0, repayment_monthly: monthly ?? 0, joint: false });
    }
  }
  for (const [type, data] of Object.entries(state.liabilitiesData ?? {})) {
    if (type === "homeloan" || !state.liabilities?.[type]) continue;
    for (const item of Object.values(data?.items ?? {})) {
      if (!item || item.source === "trade-in") continue;
      const card = type === "creditcard";
      const limit = card ? num(item.cardLimit) : type === "bnpl" ? num(item.amountBorrowed) : 0;
      const balance = num(item.currentBalance), monthly = num(item.monthlyRepayments);
      if (!limit && !balance && !monthly) continue;
      // A debt this loan pays out stops: it isn't a commitment after settlement.
      if (item.consolidate && state.loanType === "personal" && state.purpose === "debt") continue;
      out.push({ type: card ? "credit_card" : type === "personalloan" ? "personal_loan" : type, lender: item.lender || null,
        limit: limit ?? 0, balance: balance ?? 0, repayment_monthly: monthly ?? 0, joint: false });
    }
  }
  return out;
}

function assetsTotal(state) {
  let total = 0, valued = 0;
  for (const [category, on] of Object.entries(state.assets ?? {})) {
    if (!on) continue;
    for (const item of Object.values(state.assetsData?.[category]?.items ?? {})) {
      const value = num(item?.marketValue ?? item?.currentValue);
      if (value > 0) { total += value; valued += 1; }
    }
  }
  return valued || state.noAssets === true ? total : null;
}

/** Pricing facts from everything entered so far. `loan` is lenderMetrics(state): the amount, term and price. */
export function profileFacts(state, loan = {}, now = new Date()) {
  const f = {};
  const set = (key, value) => { if (value !== null && value !== undefined && !(typeof value === "number" && !Number.isFinite(value))) f[key] = value; };

  // ── about you ──
  set("applicant.age", ageOn(state.dob, now));
  set("applicant.relationship_status", RELATIONSHIP[state.relationshipStatus] ?? null);
  const dependants = num(state.dependants);
  set("applicant.dependants", dependants === null ? null : Math.max(0, Math.trunc(dependants)));
  set("application.applicant_count", state.jointApplicant ? 2 : 1);
  if (state.residency === "visa" && state.visaExpiry && loan.termMonths > 0) {
    const expiry = new Date(state.visaExpiry);
    if (!Number.isNaN(expiry.getTime())) {
      const untilExpiry = (expiry.getFullYear() - now.getFullYear()) * 12 + (expiry.getMonth() - now.getMonth());
      set("applicant.months_to_visa_expiry_at_maturity", untilExpiry - loan.termMonths);
    }
  }

  // ── where you live ──
  const home = (state.addresses ?? [])[0];
  set("applicant.postcode", postcodeOf(home));
  set("applicant.months_at_address", months(home));
  set("applicant.living_situation", LIVING[state.livingStatus] ?? null);
  if (state.livingStatus) set("applicant.is_property_owner", ["owner", "mortgage"].includes(state.livingStatus));

  // ── work ──
  const types = (state.employmentTypes ?? []).filter(Boolean);
  const main = types.find(t => t !== "not-employed") ?? null;
  if (main) set("employment.months_in_role", months(state.empHistory?.[main]?.[0]));
  // Time in full-time work across every full-time role entered (the server engine's historyMonths)
  if (main === "full-time") {
    const history = (state.empHistory?.[main] ?? []).reduce((t, e) => t + (months(e) ?? 0), 0);
    set("employment.full_time_months", history > 0 ? history : months(state.empHistory?.[main]?.[0]));
  }

  // ── income ──
  let gross = 0, taxable = 0, government = 0;
  const other = [];
  for (const type of state.incomeTypes ?? []) {
    const entry = state.incomeEntries?.[type];
    const amount = num(entry?.amount);
    if (!(amount > 0)) continue;
    const annual = amount * (PERIODS[String(entry.frequency ?? "annually").toLowerCase()] ?? 1);
    gross += annual;
    if (!TAX_FREE.has(type)) taxable += annual;
    if (GOVERNMENT.has(type)) government += annual;
    if (!["wage", "selfemployed"].includes(type)) other.push({ income_type: type, amount_annual: Math.round(annual) });
  }
  if (gross > 0) {
    set("income.net_monthly", whole((gross - incomeTax(taxable)) / 12));
    set("income.centrelink_share_pct", Math.round((government / gross) * 1000) / 10);
    set("income.other_sources", other);
  }

  // ── living costs ──
  const expenses = Object.values(state.expenses ?? {}).reduce((t, v) => t + (num(v) ?? 0), 0);
  if (expenses > 0 || state.expensesConfirmed) {
    const share = state.sharedExpenses ? Math.min(100, Math.max(0, num(state.sharedPct) ?? 100)) : 100;
    // Lenders use the higher of the customer's share and the HEM benchmark, as the server engine does (unified.py)
    let benchmark = 0;
    try { benchmark = hemPrediction(state)?.total ?? 0; } catch { benchmark = 0; }
    set("expenses.declared_monthly", whole(Math.max(expenses * share / 100, benchmark)));
  }
  const renting = ["rent---agent", "rent---private", "boarding"].includes(state.livingStatus);
  if (renting) {
    const rent = state.rent ?? {};
    const amount = rent.sole === "no" ? (num(rent.fullAmount) ?? 0) / Math.max(1, num(rent.leaseCount) ?? 2) : num(rent.amount);
    if (amount > 0) set("expenses.housing_monthly", whole(amount * (RENT_PERIODS[String(rent.frequency ?? "Monthly").toLowerCase()] ?? 12) / 12));
  } else if (["owner", "family"].includes(state.livingStatus)) {
    set("expenses.housing_monthly", 0);
  }

  // ── debts ──
  const debts = liabilityList(state);
  if (debts.length || state.noLiabilities === true) set("liabilities.list", debts);

  // ── credit file and bank statements (once checked) ──
  const score = num(state.bureauScore);
  if (score !== null && score >= 0 && score <= 1200) set("credit.equifax_comprehensive", Math.round(score));
  if (state.bankConnected && CONDUCT[state.bankConduct]) Object.assign(f, CONDUCT[state.bankConduct]);

  return f;
}

/** Inputs the pricing model takes that aren't policy facts (passed as options.pricingFacts). */
export function pricingExtras(state) {
  const out = {};
  const total = assetsTotal(state);
  if (total !== null) out["pricing.assets_total"] = total;
  // The income mix (wage, self-employed, Centrelink, rental...): the pricing model's income-stability factor, as on the server
  const types = (state.incomeTypes ?? []).filter(type => {
    const entry = state.incomeEntries?.[type];
    return num(entry?.amount) > 0;
  });
  if (types.length) out["pricing.income_types"] = types;
  return out;
}

// What each fact is, in the customer's words, for "Rate updated" notes on Anika Live.
export const FACT_WORDS = {
  "applicant.age": "your date of birth", "applicant.relationship_status": "your relationship status", "applicant.dependants": "your dependants",
  "application.applicant_count": "a joint applicant", "applicant.residency_status": "your residency", "applicant.months_to_visa_expiry_at_maturity": "your visa",
  "applicant.postcode": "your address", "applicant.months_at_address": "your time at your address",
  "applicant.living_situation": "your living situation", "applicant.is_property_owner": "your living situation",
  "employment.type": "your employment", "employment.months_in_role": "your time in your job",
  "income.gross_annual": "your income", "income.net_monthly": "your income", "income.centrelink_share_pct": "your income",
  "income.other_sources": "your income", "expenses.declared_monthly": "your living expenses", "expenses.housing_monthly": "your rent",
  "liabilities.list": "your debts", "pricing.assets_total": "your assets",   "application.loan_amount": "your loan amount", "application.term_months": "your loan term", "application.deposit_amount": "your deposit",
  "application.balloon_pct": "your balloon payment", "application.purposes": "your loan purpose", "application.product": "your loan type",
  "asset.purchase_price": "the purchase price", "asset.build_year": "the vehicle", "asset.age_at_start_years": "the vehicle",
  "asset.age_at_end_years": "the vehicle", "asset.condition": "the vehicle", "asset.powertrain": "the vehicle", "asset.type": "the asset type",
  "asset.gvm_tonnes": "the truck's GVM", "asset.make": "the vehicle", "asset.value": "the vehicle's value", "application.deposit_pct": "your deposit",
  "application.sale_type": "who you're buying from", "credit.equifax_comprehensive": "your credit score",
  "bank.dishonours_90d": "your bank statements", "bank.gambling_pct_net_monthly": "your bank statements",
};
