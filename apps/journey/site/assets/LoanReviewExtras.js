import { referenceFor } from "./VehicleReference.js";
import { financedAssets } from "./TradeInCarryover.js";
import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { AnikaAvatar } from "./AnikaPresence.js";
const { jsx, jsxs } = jsxRuntime();
const currency = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const money = value => currency.format(value);
const amount = value => Number(String(value ?? "").replace(/[$,\s]/g, "")) || 0;

export function estimateResidentIncomeTax(gross) {
  const bands = [[18200, 45000, .15], [45000, 135000, .30], [135000, 190000, .37], [190000, Infinity, .45]];
  return bands.reduce((tax, [floor, ceiling, rate]) => tax + Math.max(0, Math.min(gross, ceiling) - floor) * rate, 0);
}

export function IncomeTaxPreview({ gross }) {
  const tax = estimateResidentIncomeTax(gross);
  return jsxs("section", { className: "income-tax-preview", "aria-label": "Estimated after-tax income", children: [
    jsxs("header", { children: [jsx(AnikaAvatar, { size: 32 }), jsx("h3", { children: "Anika · Your income after tax" })] }),
    jsx("dl", { children: [["Gross / year", gross], ["Estimated income tax / year", tax], ["Estimated net / year", gross - tax], ["Estimated net / month", (gross - tax) / 12]].map(([label, value]) =>
      jsxs("div", { children: [jsx("dt", { children: label }), jsx("dd", { children: money(value) })] }, label)) }),
    jsx("p", { children: "This is a rough take-home estimate based on the income you entered. Your actual take-home pay may differ depending on your tax and deductions. We’ll confirm your income using your payslips and other supporting documents." }),
  ] });
}

export function TradeInIndicator({ vehicle, value = 0 }) {
  const reference = referenceFor(vehicle);
  const position = !reference || !value ? "" : value < reference.low ? "Below the guide" : value > reference.high ? "Above the guide" : "Within the guide";
  return jsxs("div", { className: "trade-indicator", "aria-live": "polite", children: [
    jsxs("span", { className: "trade-indicator-title", children: [jsx(AnikaAvatar, { size: 25 }), "Anika AI · Trade-in estimator"] }),
    jsx("strong", { children: reference ? `${money(reference.low)} – ${money(reference.high)}` : "Guide unavailable" }),
    jsx("span", { className: "trade-indicator-hint", children: reference ? "Published guide for this variant, before finance payout." : vehicle ? "There’s no published range in this preview for the matched variant. You can enter your expected amount below." : "Look up your vehicle to see if a published range is available." }),
    position && jsx("span", { className: "trade-guide-position", children: position }),
    reference && jsx("a", { href: reference.url, target: "_blank", rel: "noreferrer", children: "RedBook reference" }),
  ] });
}

export function TradeInPlan({ state, update, dashboard = false }) {
  if (!state.tradeIn) return null;
  const value = amount(state.tradeInValue);
  const vehicle = state.tradeInVehicle;
  const asset = Object.values(state.assetsData?.vehicles?.items ?? {}).find(row => row.source === "trade-in");
  const owing = amount(asset?.currentBalance);
  const canEstimate = value > 0 && (state.tradeInFinance === false || owing > 0);
  const net = value - owing;
  return jsxs("section", { className: "trade-plan", "aria-label": "Trade-in plan", children: [
    jsxs("header", { children: [jsx(AnikaAvatar, { size: 32 }), jsx("h3", { children: dashboard ? "Your trade-in" : "Anika · Plan your trade-in" })] }),
    dashboard && jsx("p", { children: [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(" ") || "Vehicle details pending" }),
    (dashboard || !vehicle?.lookup) && jsx(TradeInIndicator, { vehicle, value }),
    dashboard ? jsx("p", { children: value ? `Expected trade-in value ${money(value)}` : "Expected value pending" }) :
      jsxs("label", { className: "fld", children: [jsx("span", { className: "fl", children: "Expected trade-in value or dealer offer (optional)" }), jsx("input", { className: "inp", inputMode: "decimal", placeholder: "Amount in dollars", value: state.tradeInValue ?? "", onChange: event => update({ tradeInValue: event.target.value.replace(/[^0-9.]/g, "") }) })] }),
    canEstimate && jsx("strong", { children: net >= 0 ? `Potential trade-in equity ${money(net)}` : `Potential amount still owing ${money(-net)}` }),
    jsx("p", { children: "A dealer’s offer depends on condition and kilometres. The guide is for the matched sample variant, before any finance payout." }),
    jsxs("div", { className: "trade-dealer-note", children: [
      jsx(AnikaAvatar, { size: 24 }),
      jsxs("div", { children: [jsx("strong", { children: "Anika AI · What happens next" }),
        jsx("p", { children: "Once your finance is approved, a dealer in Lumio’s network may make an offer for your trade-in." })] }),
    ] }),
    !dashboard && jsx("small", { children: "Only your cash deposit is used in the loan estimate." }),
  ] });
}

export function CarriedLoans({ state }) {
  const loans = financedAssets(state).filter(item => item.category !== "realestate");
  if (!loans.length) return null;
  return jsxs("section", { className: "carried-loans", children: [
    jsx("h3", { children: "Loans from your assets" }),
    jsx("p", { children: "These are already included. Edit them on the Assets step and add only other debts below." }),
    jsx("ul", { children: loans.map(item => jsxs("li", { children: [
      jsx("strong", { children: item.description || item.address || item.lender || "Asset loan" }),
      jsx("span", { children: item.currentBalance ? `${money(amount(item.currentBalance))} owing` : "Balance needed on Assets" }),
    ] }, item.id)) }),
  ] });
}
