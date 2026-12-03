import { s as jsxRuntime, ft as stepIndex, x as missingForStep } from "./shield-check-BdBqE7n9.js";

const { jsx, jsxs } = jsxRuntime();
const money = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const periods = {
  weekly: { label: "Weekly", unit: "week", count: 52 },
  fortnightly: { label: "Fortnightly", unit: "fortnight", count: 26 },
  monthly: { label: "Monthly", unit: "month", count: 12 },
};

export function repaymentFor(offer, frequency) {
  const { unit, count } = periods[frequency] ?? periods.weekly;
  const explicit = offer[frequency];
  const monthly = Number.isFinite(offer.monthly) ? offer.monthly : Number.isFinite(offer.weekly) ? offer.weekly * 52 / 12 : null;
  const amount = Number.isFinite(explicit) ? explicit : monthly === null ? null : monthly * 12 / count;
  return { amount, text: amount === null ? "Quote required" : `${money.format(amount)} / ${unit}` };
}

export function RepaymentButtons({ value, onChange }) {
  return jsxs("fieldset", {
    className: "repayment-switch",
    children: [
      jsx("legend", { children: "Repayment frequency" }),
      jsx("div", { children: Object.entries(periods).map(([key, period]) => jsx("button", {
        type: "button", "aria-pressed": value === key, onClick: () => onChange(key), children: period.label,
      }, key)) }),
    ],
  });
}

export function serviceabilityReady(state) {
  return ["assets", "liabilities", "expenses"].every(step =>
    state?.completedScreens?.includes(stepIndex(step)) && missingForStep(step, state).length === 0);
}

export function LenderBudget({ budget }) {
  const status = Number.isFinite(budget?.monthlyBalance) ? budget.status : "pending";
  const label = { surplus: "Repayments covered", tight: "Tight repayment buffer", shortfall: "Repayment shortfall", pending: "Estimate pending" }[status];
  return jsxs("span", {
    className: "lender-budget", "data-budget": status,
    children: [
      jsx("span", { children: "Serviceability" }),
      jsxs("strong", { children: [jsx("i", { "aria-hidden": true }), label] }),
      status !== "pending" && jsx("span", { className: "budget-value", children: `${money.format(budget.monthlyBalance)} / month estimated balance` }),
    ],
  });
}

export const budgetExplanation = "Serviceability shows the estimated monthly balance after expenses and debt repayments, including the proposed loan. It uses the assessment repayment, which can be higher than the starting-rate estimate shown. The lender confirms affordability.";
