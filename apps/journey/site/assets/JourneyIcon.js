import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";

const { jsx } = jsxRuntime();
const icons = new Set([
  "personal", "car", "caravan", "motorbike", "motorhome", "novated", "bizvehicle",
  "equipment", "bizunsecured", "debt", "income", "assets", "documents", "identity",
  "bank", "repayments", "fees", "support",
]);
const customIcons = new Set([
  "finance-chattel", "finance-lease", "finance-hire", "asset-secondary", "asset-tertiary", "market-decision", "market-settlement", "business-sole", "business-company", "business-trust", "business-partnership",
  "powertrain-ev", "powertrain-phev", "powertrain-combustion", "powertrain-unknown",
  "vehicle-new", "vehicle-used", "vehicle-demo", "vehicle-dealer", "vehicle-private",
  "vehicle-found", "vehicle-looking", "loan-details",
  "income-rental", "income-investment", "income-family", "income-pension",
  "income-child", "income-super", "income-selfemployed", "income-other",
  "purpose-renovation", "purpose-travel", "purpose-wedding", "purpose-education", "purpose-gap", "purpose-other", "purpose-medical", "purpose-furnishing", "purpose-solar",
]);
const stages = {
  loanuse: "personal", eligibility: "identity", product: "car", loandetails: "loan-details",
  business: "bizunsecured", financials: "income", businessal: "assets", directors: "identity",
  profile: "identity", income: "income", assets: "assets", liabilities: "debt", expenses: "fees",
  privacy: "identity", digitalsecurity: "personal", summary: "fees", lenders: "bank",
  signup: "identity", documentsupload: "documents", connectbanks: "bank",
  verificationstatus: "identity", dashboard: "repayments",
};
export const stageIcon = stage => stages[stage] ?? "support";

export function JourneyIcon({ name, className = "" }) {
  const asset = icons.has(name) || customIcons.has(name) ? name : "support";
  const extension = customIcons.has(asset) ? ".svg" : ".webp";
  return jsx("span", {
    className: "lumio-journey-icon " + className,
    "aria-hidden": true,
    children: jsx("img", { alt: "", src: new URL("./journey-icons/" + asset + extension, import.meta.url).href }),
  });
}
