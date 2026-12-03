import { LoanSummaryLayout } from "./LoanSummaryLayout.js";
import { serviceabilityReady } from "./LenderBudget.js";
import { AnikaAvatar, AnikaSpeech } from "./AnikaPresence.js";
import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";

const { jsx, jsxs } = jsxRuntime();
const currency = new Intl.NumberFormat("en-AU", {
  style: "currency", currency: "AUD", maximumFractionDigits: 0,
});
const money = value => Number.isFinite(value) ? currency.format(value) : "Unavailable";
const multiple = value => Number.isFinite(value) ? `${value.toFixed(2)}×` : "Unavailable";

export function estimateDti(income, balances, amount) {
  if (!Number.isFinite(income) || income <= 0 || !Number.isFinite(amount) || amount <= 0
      || !Array.isArray(balances) || balances.some(value => !Number.isFinite(value) || value < 0)) {
    return null;
  }
  return (amount + balances.reduce((sum, value) => sum + value, 0)) / income;
}

function metric(label, value, detail) {
  return jsxs("div", { className: "review-metric", children: [
    jsx("dt", { children: label }),
    jsx("dd", { children: value }),
    jsx("p", { children: detail }),
  ] });
}

export function SummaryOverview({ state, assessment, estimate, actions, sections }) {
  const layout = jsx(LoanSummaryLayout, { state, assessment, sections });
  if (state.loanType === "novated") return jsxs("div", { className: "review-overview", children: [layout, actions] });
  const loan = assessment?.profile?.loan;
  const business = assessment?.business;
  const service = business?.svc ?? assessment?.serviceability;
  const income = assessment?.income?.assessedAnnual;
  const ready = Boolean(assessment?.recommendation?.status !== "incomplete" && service && (business ? service.mode === "dscr" : income > 0)
    && Number.isFinite(service.surplus) && loan?.amount > 0 && loan?.termMonths > 0);
  const covers = ready && (business ? service.dscrOk : service.surplusOk);
  const result = !ready ? "pending" : service.surplus < 0 || !covers && assessment.headline?.status !== "amber"
    ? "shortfall" : !covers || assessment.headline?.status === "amber" ? "tight" : "met";
  const resultLabel = {pending:"More details needed",shortfall:"Repayment shortfall",tight:"Tight repayment buffer",met:"Repayment check met"}[result];
  const dti = !business && loan ? estimateDti(
    income, assessment.profile.liabilities?.map(item => item.balance), loan.amount,
  ) : null;
  const note = {
    pending: "I need enough financial and loan information to estimate how the repayments fit your budget.",
    shortfall: "The figures entered fall short of this repayment check. Review your income, costs and loan details.",
    tight: "Your figures show a tight buffer after repayments and living costs. Review the estimate before continuing.",
    met: "The figures entered meet this indicative repayment check.",
  }[result];
  return jsxs("div", { className: "review-overview", children: [
    serviceabilityReady(state) && jsxs("section", { className: "review-anika", "aria-labelledby": "review-anika-title", "aria-busy": !!estimate?.updating, children: [
      jsxs("header", { children: [
        jsx(AnikaAvatar, { size: 50 }),
        jsxs("div", { children: [
          jsx("p", { className: "review-label", children: "Anika’s serviceability estimate" }),
          jsx("h2", { id: "review-anika-title", children: "How the loan fits your budget" }),
        ] }),
      ] }),
      jsxs("div", { className: "review-result", "data-result": result, children: [
        jsx("strong",{children:resultLabel}),
        jsx("p",{children: estimate?.updating ? "Updating your estimate…" : estimate?.error ? "Showing the last available estimate." : note}),
        jsx("strong", { className: "review-balance", children: ready ? `${money(service.surplus)} / month` : "Estimate pending" }),
      ] }),
      jsxs("dl", { className: "review-metrics", children: [
        business
          ? metric("Business repayment cover", multiple(ready ? service.dscr : null), "Business earnings relative to debt repayments")
          : metric("Debt-to-income ratio (DTI)", multiple(dti), "Recorded debt balances plus this loan, divided by yearly income before tax. Before any debts are refinanced."),
        business
          ? metric("Business earnings", money(service?.ebitda), "Yearly earnings used in the estimate")
          : metric("Income going to repayments", ready && Number.isFinite(service.dsr) ? `${service.dsr.toFixed(0)}%` : "Unavailable", "Share of gross income going to repayments, including this loan"),
        metric("Assessment basis", business ? "Business earnings" : "Household budget", business ? "After the repayments used in this estimate" : "After tax, living costs and estimated repayments"),
      ] }),
      jsx("p", { className: "review-footnote", children: "This is an indicative check. The lender verifies your information, applies its own criteria and makes the credit decision." }),
    ] }),
    layout,
    actions,
  ] });
}
