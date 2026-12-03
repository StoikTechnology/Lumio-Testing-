// Debt consolidation on the Liabilities step (personal loan, purpose "Debt consolidation").
//
// Each personal loan, credit card and buy now pay later account gets a Consolidate button instead of the
// "Include this debt in your new loan?" switch. Anika's calculation sits above the debts:
//   · the payout (balances of the debts chosen) against the loan amount;
//   · loan larger: the customer chooses what the rest is for, or lowers the loan to the payout;
//   · loan smaller: the loan amount is raised to the payout, so every chosen debt is paid out in full.
// The numbers are the API's (assessment.consolidation, app/engine/consolidation.py) once the estimate has caught
// up; until then the same rules from ConsolidationRules.js, so the screen answers straight away.
import { mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { AnikaAvatar } from "./AnikaPresence.js";
import { consolidationApplies, consolidationPlan, LOWER_LOAN, SURPLUS_USES } from "./ConsolidationRules.js";

const React = interop(reactModule(), 1);
const k = jsxRuntime();
const money = value => "$" + Math.round(value).toLocaleString("en-AU");

/** The button on each debt that can be consolidated. */
export function ConsolidateButton({ on, balance, onToggle }) {
  const owing = parseFloat(String(balance ?? "").replace(/[$,\s]/g, "")) || 0;
  return k.jsxs("div", { className: "consolidate-row" + (on ? " on" : ""), children: [
    k.jsx("span", { className: "consolidate-note", children: on
      ? owing > 0 ? `Paid out by your new loan: ${money(owing)}` : "Paid out by your new loan. Enter the balance owing."
      : "Pay this off with your new loan?" }),
    k.jsx("button", { type: "button", className: "consolidate-btn" + (on ? " on" : ""), "aria-pressed": on, onClick: onToggle,
      children: on ? "✓ Consolidating" : "Consolidate" }),
  ] });
}

/** Anika's consolidation calculation, the remaining balance choice, and the loan amount adjustment. */
export function ConsolidationPanel({ state, assessment, updateState }) {
  const local = consolidationPlan(state);
  const api = assessment?.consolidation;
  // The API's figures once they're for these debts and this loan amount.
  const plan = api && local && api.count === local.count && api.payout === local.payout && api.loanAmount === local.loanAmount ? api : local;
  const adjustedFrom = state.consolidationAdjustedFrom;

  // Debts more than the loan: raise the loan to the payout. "Borrow only what I'm consolidating": keep it there.
  React.useEffect(() => {
    if (!local || !local.count || !local.requiredLoanAmount) return;
    const target = local.requiredLoanAmount;
    if (local.shortfall > 0) {
      updateState({ loanAmount: target, consolidationAdjustedFrom: state.consolidationAdjustedFrom ?? (local.loanAmount || null) });
    } else if (state.consolidationSurplusUse === LOWER_LOAN && local.loanAmount !== target) {
      updateState({ loanAmount: target });
    }
  }, [local?.count, local?.shortfall, local?.requiredLoanAmount, local?.loanAmount, state.consolidationSurplusUse]);

  if (!consolidationApplies(state) || !plan) return null;
  const choose = id => updateState(id === LOWER_LOAN
    ? { consolidationSurplusUse: LOWER_LOAN, loanAmount: plan.requiredLoanAmount ?? state.loanAmount }
    : { consolidationSurplusUse: id });
  const chosen = plan.debts.filter(d => d.consolidate);
  const message = !plan.debts.length
    ? "You're borrowing to consolidate debts. Add your personal loans, credit cards and buy now pay later accounts below, then tap Consolidate on each one to pay off."
    : !plan.count
      ? "Tap Consolidate on each debt you want this loan to pay off. I'll work out the payout and check it against your loan amount."
      : plan.surplus > 0
        ? `Paying out ${plan.count === 1 ? "this debt" : plan.count === 2 ? "both debts" : `these ${plan.count} debts`} takes ${money(plan.payout)}. Your loan is ${money(plan.loanAmount)}, so ${money(plan.surplus)} is left over. Tell me what it's for, or borrow only what you're consolidating.`
        : `Your loan of ${money(plan.loanAmount)} pays out ${plan.count === 1 ? "this debt" : plan.count === 2 ? "both debts" : `all ${plan.count} debts`} in full.${adjustedFrom && adjustedFrom < plan.loanAmount ? ` I raised it from ${money(adjustedFrom)} so nothing is left owing.` : ""}`;

  return k.jsxs("section", { className: "consolidation-panel", "data-req": "consolidation", "aria-labelledby": "consolidation-title", children: [
    k.jsxs("div", { className: "consolidation-head", children: [
      k.jsx(AnikaAvatar, { size: 30 }),
      k.jsxs("div", { children: [
        k.jsx("h3", { className: "consolidation-title", id: "consolidation-title", children: "Anika's debt consolidation" }),
        k.jsx("p", { className: "consolidation-msg", role: "status", children: message }),
      ] }),
    ] }),
    chosen.length > 0 && k.jsxs("div", { className: "consolidation-calc", children: [
      ...chosen.map((d, i) => k.jsxs("div", { className: "consolidation-line", children: [
        k.jsx("span", { children: `${d.label}${d.lender && d.lender !== "—" ? ` · ${d.lender}` : ""}` }),
        k.jsx("span", { children: money(d.balance) }),
      ] }, `${d.type}-${i}`)),
      k.jsxs("div", { className: "consolidation-line total", children: [k.jsx("span", { children: "Debts to pay out" }), k.jsx("span", { children: money(plan.payout) })] }),
      k.jsxs("div", { className: "consolidation-line", children: [k.jsx("span", { children: "Your loan amount" }), k.jsx("span", { children: money(plan.loanAmount) })] }),
      plan.surplus > 0 && k.jsxs("div", { className: "consolidation-line extra", children: [k.jsx("span", { children: "Left over" }), k.jsx("span", { children: money(plan.surplus) })] }),
      plan.monthlyFreed > 0 && k.jsxs("div", { className: "consolidation-line freed", children: [
        k.jsx("span", { children: "Repayments that stop" }), k.jsx("span", { children: `${money(plan.monthlyFreed)} a month` })] }),
      k.jsx("p", { className: "consolidation-fine", children: "Payout figures are your balances today. Your lender confirms the exact payout amounts before settlement." }),
    ] }),
    plan.surplus > 0 && k.jsxs("div", { className: "consolidation-surplus", "data-req": "consolidation-surplus", children: [
      k.jsx("div", { className: "consolidation-q", id: "consolidation-surplus-q", children: `What will you use the remaining ${money(plan.surplus)} for?` }),
      k.jsxs("div", { className: "consolidation-chips", role: "radiogroup", "aria-labelledby": "consolidation-surplus-q", children: [
        k.jsx("button", { type: "button", role: "radio", "aria-checked": state.consolidationSurplusUse === LOWER_LOAN,
          className: "consolidation-chip lower" + (state.consolidationSurplusUse === LOWER_LOAN ? " on" : ""), onClick: () => choose(LOWER_LOAN),
          children: `Borrow only ${money(plan.requiredLoanAmount ?? plan.payout)}` }),
        ...SURPLUS_USES.map(u => k.jsx("button", { type: "button", role: "radio", "aria-checked": state.consolidationSurplusUse === u.id,
          className: "consolidation-chip" + (state.consolidationSurplusUse === u.id ? " on" : ""), onClick: () => choose(u.id), children: u.label }, u.id)),
      ] }),
      state.consolidationSurplusUse === "other" && k.jsxs("div", { className: "fld", style: { marginTop: 10, marginBottom: 0 }, children: [
        k.jsx("label", { className: "fl", htmlFor: "consolidation-note", children: "What is it for?" }),
        k.jsx("input", { id: "consolidation-note", className: "inp", maxLength: 120, placeholder: "For example, moving costs",
          value: state.consolidationSurplusNote ?? "", onChange: e => updateState({ consolidationSurplusNote: e.target.value }) }),
      ] }),
    ] }),
  ] });
}
