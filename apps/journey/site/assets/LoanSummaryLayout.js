import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { repaymentFor } from "./LenderBudget.js";
import { JourneyIcon } from "./JourneyIcon.js";

const { jsx, jsxs } = jsxRuntime();
const amountFormat = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });
const money = value => Number.isFinite(value) ? amountFormat.format(value) : undefined;
const valueText = value => value ?? "Not available yet";

function rows(entries) {
  return jsx("dl", { className: "lumio-summary-rows", children: entries.map(([label, value]) =>
    jsxs("div", { children: [jsx("dt", { children: label }), jsx("dd", { children: valueText(value) })] }, label)
  ) });
}

export function LoanSummaryLayout({ state, assessment, sections }) {
  const loan = assessment?.profile?.loan;
  const lease = state.loanType === "novated";
  const cards = assessment?.cards ?? [];
  const offer = lease ? undefined : cards.find(card => card.id === state.selectedLender) ?? cards[0];
  const frequency = state.displayRepaymentFrequency ?? "weekly";
  const frequencyLabel = { weekly: "Weekly", fortnightly: "Fortnightly", monthly: "Monthly" }[frequency] ?? "Weekly";
  const term = loan?.termMonths ?? (Number(state.loanTerm) || undefined);
  const lender = offer?.displayName;
  const employer = (state.employmentTypes ?? []).map(type => state.empHistory?.[type]?.[0]?.employer).find(Boolean);
  const annualKm = state.novatedLease?.annualKm;
  const vehicle = [state.vehicle?.year, state.vehicle?.make, state.vehicle?.model].filter(Boolean).join(" ");
  const requested = loan?.amount ?? (Number(state.loanAmount) || undefined);
  return jsxs("div", { className: "lumio-summary-split", children: [
    jsxs("section", { className: "lumio-summary-main", "aria-labelledby": "lumio-summary-title", children: [
      jsx("h1", { id: "lumio-summary-title", children: "Loan summary" }),
      jsxs("header", { className: "lumio-summary-heading", children: [
        jsx(JourneyIcon, { name: state.loanType }),
        jsxs("div", { children: [
          jsx("h2", { id: "lumio-summary-product", children: loan?.productLabel ?? (lease ? "Novated leasing" : "Loan details") }),
          jsx("p", { children: lender ? lender + (offer.id === state.selectedLender ? "" : " · Indicative match") : "Lender to be confirmed" }),
        ] }),
      ] }),
      jsxs("dl", { className: "lumio-summary-metrics", children: [
        jsxs("div", { children: [
          jsx(JourneyIcon, { name: "fees" }),
          jsxs("div", { children: [jsx("dt", { children: "Interest rate" }), jsx("dd", { children: valueText(offer?.rate) })] }),
        ] }),
        jsxs("div", { children: [
          jsx(JourneyIcon, { name: "personal" }),
          jsxs("div", { children: [
            jsx("dt", { children: Number.isFinite(offer?.principal) ? "Amount financed" : lease ? "Estimated vehicle price" : "Requested amount" }),
            jsx("dd", { children: valueText(money(offer?.principal ?? requested)) }),
          ] }),
        ] }),
      ] }),
      jsx("h3", { children: lease ? "Lease details" : "Loan details" }),
      rows([
        ...lease ? [
          ["Employer", employer],
          ["Employer participation", { yes: "Confirmed", no: "Required" }[state.novatedLease?.employerSupport]],
          ["Vehicle", vehicle || "Still choosing"],
          ["Annual kilometres", annualKm ? annualKm + " km" : undefined],
        ] : [["Repayment frequency", frequencyLabel]],
        ["Estimated repayment", offer ? repaymentFor(offer, frequency).text : undefined],
        [lease ? "Preferred lease term" : "Loan term", term ? term + " months" : undefined],
      ]),
      jsx("h3", { children: "Fees and charges" }),
      rows([
        ["Account keeping", typeof offer?.monthlyFee === "string" && offer.monthlyFee.startsWith("$") ? offer.monthlyFee + " / month" : offer?.monthlyFee],
        ["Establishment", offer?.estFee],
        ["Origination / brokerage", offer?.brokFee],
        ["Early termination", offer?.etFee],
      ]),
      lease && jsx("p", { className: "lumio-summary-note", children: "The lease provider confirms payroll deductions, fees and the residual in your quote." }),
      offer && jsx("p", { className: "lumio-summary-note", children: "Amounts are indicative. The lender confirms rates, repayments and fees after assessment." }),
    ] }),
    sections && jsx("aside", { className: "lumio-summary-review", "aria-labelledby": "summary-review-title", children: sections }),
  ] });
}
