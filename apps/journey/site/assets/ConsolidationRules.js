// Debt consolidation and employment history rules for the journey's instant Continue checks.
//
// These mirror the API (services/api/app/engine/consolidation.py and app/validation/requirements.py), which
// re-checks every save; Anika's calculation on screen comes from the API's estimate (assessment.consolidation)
// when it's there. Keep the two in step.

export const CONSOLIDATABLE = ["personalloan", "creditcard", "bnpl"];
export const LOWER_LOAN = "lower";
export const SURPLUS_USES = [
  { id: "renovation", label: "Home improvements" },
  { id: "vehicle", label: "A vehicle" },
  { id: "travel", label: "Holiday and travel" },
  { id: "medical", label: "Medical or dental costs" },
  { id: "education", label: "Education" },
  { id: "emergency", label: "A savings buffer for emergencies" },
  { id: "other", label: "Something else" },
];
const LABEL = { personalloan: "Personal loan", creditcard: "Credit card", bnpl: "BNPL" };
export const EMPLOYMENT_HISTORY_MONTHS = 36;

const amount = value => {
  const n = parseFloat(String(value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const cents = n => Math.round(n * 100) / 100;

/** Personal loan for debt consolidation. */
export const consolidationApplies = state =>
  state?.loanType === "personal" && state?.purpose === "debt" && state?.loanUse !== "business";

export const wholeDollars = n => (n > 0 ? Math.ceil(Math.round(n * 100) / 100) : 0);

/** The debts that can be consolidated, the payout and what's left over (the API's summary, for instant checks). */
export function consolidationPlan(state) {
  if (!consolidationApplies(state)) return null;
  const debts = [];
  for (const type of CONSOLIDATABLE) {
    if (!state.liabilities?.[type]) continue;
    for (const item of Object.values(state.liabilitiesData?.[type]?.items ?? {})) {
      if (!item || item.source === "hecs" || item.source === "trade-in") continue;
      const hasAny = type === "creditcard"
        ? amount(item.cardLimit) || amount(item.currentBalance)
        : amount(item.currentBalance) || amount(item.monthlyRepayments) || amount(item.amountBorrowed);
      if (!hasAny) continue;
      debts.push({ type, label: LABEL[type], lender: item.lender || "—", balance: amount(item.currentBalance),
        monthly: amount(item.monthlyRepayments), consolidate: !!item.consolidate });
    }
  }
  const chosen = debts.filter(d => d.consolidate);
  const payout = cents(chosen.reduce((t, d) => t + d.balance, 0));
  const loan = amount(state.loanAmount);
  const surplus = chosen.length && loan - payout >= 1 ? cents(loan - payout) : 0;
  const shortfall = chosen.length && payout > loan ? cents(payout - loan) : 0;
  const use = SURPLUS_USES.some(u => u.id === state.consolidationSurplusUse) || state.consolidationSurplusUse === LOWER_LOAN
    ? state.consolidationSurplusUse : null;
  return {
    debts, count: chosen.length, payout, monthlyFreed: cents(chosen.reduce((t, d) => t + d.monthly, 0)), loanAmount: loan,
    surplus, shortfall, requiredLoanAmount: chosen.length ? wholeDollars(payout) : null, surplusUse: use,
    needsSurplusUse: surplus > 0 && use === null,
  };
}

/** What Continue still needs on Liabilities for debt consolidation. */
export function consolidationMissing(state) {
  const plan = consolidationPlan(state);
  if (!plan) return [];
  if (plan.count === 0) return [{ label: "Choose the debts to consolidate: tap Consolidate on each personal loan, credit card or buy now pay later account", target: '[data-req="consolidation"]' }];
  if (plan.shortfall > 0) return [{ label: "Your loan amount needs to cover the debts you're consolidating", target: '[data-req="consolidation"]' }];
  if (plan.needsSurplusUse) return [{ label: "Tell us what the rest of your loan is for, or lower your loan amount", target: '[data-req="consolidation-surplus"]' }];
  if (plan.surplusUse === "other" && plan.surplus > 0 && !String(state.consolidationSurplusNote ?? "").trim())
    return [{ label: "Tell us what the rest of your loan is for", target: '[data-req="consolidation-surplus"]' }];
  if (plan.surplusUse === LOWER_LOAN && plan.surplus > 0) return [{ label: "Lower your loan amount to the amount you're consolidating", target: '[data-req="consolidation-surplus"]' }];
  return [];
}

// ── employment history ─────────────────────────────────────────────────────
const EMP_LABEL = { "full-time": "Full time job", "part-time": "Part time job", casual: "Casual job", contract: "Contract job", "self-employed": "Self employed" };

export const monthsIn = e => Math.max(0, Math.trunc(Number(e?.years) || 0)) * 12 + Math.min(11, Math.max(0, Math.trunc(Number(e?.months) || 0)));

export function duration(months) {
  const y = Math.floor(Math.max(0, months) / 12), m = Math.max(0, months) % 12;
  const parts = [...(y ? [`${y} year${y === 1 ? "" : "s"}`] : []), ...(m ? [`${m} month${m === 1 ? "" : "s"}`] : [])];
  return parts.join(" ") || "0 months";
}

/** Years in each current role, and three years of history for the main employment type. */
export function employmentMissing(state) {
  const types = (state?.employmentTypes ?? []).filter(Boolean);
  const out = [];
  for (const t of types) {
    const years = state.empHistory?.[t]?.[0]?.years;
    if (years === undefined || years === null || years === "")
      out.push({ label: `${EMP_LABEL[t] ?? "Your employment"}: enter your years in role`, target: `[data-req="emp-years-${t}"]` });
  }
  if (types.length) {
    const main = types[0];
    const history = Array.isArray(state.empHistory?.[main]) ? state.empHistory[main] : [];
    const total = history.reduce((t, e) => t + monthsIn(e), 0);
    if (total < EMPLOYMENT_HISTORY_MONTHS)
      out.push({ label: `Lenders need 3 years of employment history. Add ${duration(EMPLOYMENT_HISTORY_MONTHS - total)} of previous employment`, target: `[data-req="emp-history-${main}"]` });
  }
  return out;
}
