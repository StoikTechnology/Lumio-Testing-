import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { AnikaAvatar } from "./AnikaPresence.js";
import { estimateAnnualRunningCosts } from "./NovatedLeaseRules.js";

const { jsx, jsxs } = jsxRuntime();
const money = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });

export function LeaseEmployerQuestion({ value, update }) {
  return jsxs("fieldset", { className: "lease-inline", "data-req": "lease-employer", children: [
    jsx("legend", { children: "Does your employer offer novated leasing? *" }),
    jsx("div", { className: "lease-choices", children: [["yes", "Yes"], ["no", "No"]].map(([answer, label]) =>
      jsxs("label", { children: [
        jsx("input", { type: "radio", name: "lease-employer-support", value: answer, checked: value === answer, onChange: () => update(answer) }),
        label,
      ] }, answer)) }),
    value === "no" && jsx("p", { children: "Anika · A novated lease needs your employer’s participation. You can continue entering your details or choose a car loan instead." }),
  ] });
}

export function LeaseRunningCosts({ state, update }) {
  const lease = state.novatedLease ?? {};
  const estimate = estimateAnnualRunningCosts(lease.annualKm, state.vehiclePowertrain);
  return jsxs("section", { className: "lease-inline lease-running-costs", children: [
    jsx("label", { htmlFor: "lease-annual-km", children: "Estimated kilometres per year *" }),
    jsx("input", {
      id: "lease-annual-km", className: "input", type: "number", inputMode: "numeric", min: 1, max: 100000, step: 1,
      placeholder: "e.g. 15000", value: String(lease.annualKm ?? "").replaceAll(",", ""),
      onChange: event => update({ novatedLease: { ...lease, annualKm: event.target.value } }),
    }),
    jsxs("div", { className: "lease-cost-estimate", children: [
      jsxs("h3", { children: [jsx(AnikaAvatar, { size: 25 }), "Anika’s annual running-cost estimate"] }),
      jsx("div", { "aria-live": "polite", children: estimate
        ? jsxs("p", { children: [jsx("strong", { children: money.format(estimate.total) }), " per year · illustrative budget"] })
        : jsx("p", { children: "Enter your annual kilometres to see a sample budget for fuel or charging, servicing, registration and insurance." }) }),
      estimate && jsxs("details", { children: [
        jsx("summary", { children: "See the cost breakdown" }),
        jsx("ul", { children: [
          ["Fuel or charging", estimate.fuel],
          ["Servicing and tyres", estimate.maintenance],
          ["Registration", estimate.registration],
          ["Insurance", estimate.insurance],
        ].map(([label, amount]) => jsx("li", { children: label + " · " + money.format(amount) }, label)) }),
        jsx("p", { children: "I used sample costs of " + Math.round(estimate.energyRate * 100) + " cents per km for energy and " + Math.round(estimate.maintenancePerKm * 100) + " cents per km for upkeep, plus fixed registration and insurance allowances. Actual costs vary by vehicle, location and usage." }),
      ] }),
      estimate && jsx("p", { children: "Your lease provider confirms running costs included in the quote. This estimate excludes lease repayments and tax effects." }),
    ] }),
  ] });
}
