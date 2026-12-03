import { t as Icon } from "./Icon-WHWbIJbM.js";
import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { AnikaAvatar } from "./AnikaPresence.js";
import { repaymentFor } from "./LenderBudget.js";

const { jsx, jsxs } = jsxRuntime();
const currency = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });

export function MatchExplanation({ offers, assessment, frequency }) {
  const first = offers[0];
  const compared = offers.filter(offer => Number.isFinite(offer.totalCost) && offer.totalCost > 0 && offer.term === first?.term);
  const lowest = compared.length > 1 ? compared.reduce((best, offer) => offer.totalCost < best.totalCost ? offer : best) : null;
  const payment = first && repaymentFor(first, frequency);
  const checks = [
    ["User", "Your details", "Income, expenses, debts and credit file when available."],
    ["ShieldCheck", "Lender rules", "Policy fit and indicative approval likelihood."],
    ["DollarSign", "Full cost", "Compare total repayments for the same term. Comparison rates use a standard example."],
  ];

  return jsxs("section", { className: "match-explanation", "aria-labelledby": "match-explanation-heading", children: [
    jsxs("header", { children: [
      jsx(AnikaAvatar, { size: 42 }),
      jsxs("div", { children: [
        jsx("span", { className: "match-explanation-byline", children: "Anika AI" }),
        jsx("h2", { id: "match-explanation-heading", children: "How I found your matches" }),
      ] }),
    ] }),
    jsx("p", { children: first
      ? `${first.displayName} leads the displayed matches at a starting rate of ${first.rate} p.a.${payment.amount === null ? "" : ` and an estimated ${payment.text}`}.`
      : "I use your application and our lender policies to check which options may fit." }),
    lowest && jsxs("div", { className: "match-lowest-total", children: [
      jsx("span", { children: "Lowest estimated total repayments among the matches shown" }),
      jsx("strong", { children: `${lowest.displayName} · ${currency.format(lowest.totalCost)}` }),
    ] }),
    jsx("ol", {className:"match-steps",children:checks.map(([icon,label,value]) =>
      jsxs("li",{children:[jsx("span",{className:"match-step-icon","aria-hidden":true,children:jsx(Icon,{name:icon,size:18})}),jsx("strong",{children:label}),jsx("p",{children:value})]},label))}),
    jsx("small", { children: "The lender confirms your rate, fees and approval after reviewing your application and documents." }),
  ] });
}
