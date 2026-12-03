import { AnikaRecommendations } from "./AnikaRecommendations.js";
import { AnikaAvatar } from "./AnikaPresence.js";
import { financeStructureLabel } from "./CommercialFinanceStructures.js";
import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { reviewStructure } from "./AnikaLoanStructure.js";

const { jsx, jsxs } = jsxRuntime();
const money = new Intl.NumberFormat("en-AU", {
  style: "currency", currency: "AUD", maximumFractionDigits: 0,
});
const percent = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const assetProducts = new Map([
  ["car", "car"], ["caravan", "caravan"], ["motorbike", "motorcycle"], ["motorhome", "motorhome"],
  ["bizvehicle", null], ["equipment", null],
]);
const powertrains = new Map([
  ["ev", "Electric"], ["phev", "Plug in hybrid"], ["combustion", "Petrol or diesel"],
]);

const number = value => {
  if (value == null || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

function registrationMonths(value, now) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date > now) return null;
  return (now.getUTCFullYear() - date.getUTCFullYear()) * 12
    + now.getUTCMonth() - date.getUTCMonth() - Number(now.getUTCDate() < date.getUTCDate());
}

export function lenderMetrics(state, now = new Date()) {
  const product = state.loanType;
  const assetPurchase = assetProducts.has(product);
  const commercial = ["bizvehicle", "equipment", "bizunsecured"].includes(product);
  const price = number(state.loanAmount);
  const deposit = assetPurchase ? number(state.deposit) : null;
  const term = number(state.loanTerm);
  const amount = assetPurchase && deposit !== null && price !== null ? Math.max(0, price - deposit) : price;
  const year = state.vehicleFound === true ? number(state.vehicle?.year) : null;
  const age = year >= 1900 && year <= now.getUTCFullYear() ? now.getUTCFullYear() - year : null;
  const business = state.business ?? {};
  const channel = ["dealer", "private"].includes(state.purchaseType) ? state.purchaseType : null;
  const facts = {
    "application.loan_amount": amount,
    "application.term_months": term,
    "application.deposit_amount": deposit,
    "application.sale_type": assetPurchase ? channel : null,
    "asset.purchase_price": assetPurchase ? price : null,
    "asset.type": assetProducts.get(product),
    "asset.age_at_start_years": age,
    "asset.age_at_end_years": age === null || term === null ? null : age + term / 12,
    "business.director_homeowner": commercial && typeof state.directorPropertyOwner === "boolean" ? state.directorPropertyOwner : null,
    "business.abn_months": registrationMonths(business.abnRegisteredFrom, now),
    "business.gst_registered": typeof business.gstRegistered === "boolean" ? business.gstRegistered : null,
    "business.gst_months": registrationMonths(business.gstRegisteredFrom, now),
  };
  const structure = reviewStructure(facts, { security: assetPurchase ? "secured" : state.securityType, regime: commercial ? "commercial" : "consumer" });
  return {
    ...structure,
    assetClass: commercial && assetPurchase ? ({primary:"Primary",secondary:"Secondary",tertiary:"Tertiary"})[state.equipmentClass] : null,
    powertrain: product === "car" ? powertrains.get(state.vehiclePowertrain) ?? null : null,
    indicativeLvr: assetPurchase && price > 0 && amount !== null && deposit !== null ? 100 * amount / price : null,
    next: !term ? "Choose a loan term to refine the assessment."
      : assetPurchase && !channel ? "Tell me whether you’re buying from a dealer or a private seller."
      : assetPurchase && age === null ? "Add the vehicle or equipment year when you know it."
      : commercial && structure.commercial.abnMonths === null ? "Confirm the business registration details to refine the assessment."
      : null,
  };
}

export function AnikaLenderMetrics() { return null; }
