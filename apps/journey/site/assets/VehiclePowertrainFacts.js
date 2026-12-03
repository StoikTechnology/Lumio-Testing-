// Vehicle powertrain for lender pricing: electric (EV), plug-in hybrid (PHEV) or combustion.
//
// Lenders price electric and plug-in hybrid vehicles differently (catalog rules keyed on asset.is_green and
// asset.is_battery_electric: Firstmac new green car rates, Metro Finance, Wisr, Liberty, Plenti, MONEYME, Resimac,
// Flexicommercial and others). The journey's answer is state.vehiclePowertrain: "ev", "phev", "combustion" or "" (not
// sure yet). When the customer hasn't answered and their vehicle has been identified (rego lookup or catalogue),
// the vehicle's fuel type answers it, and Loan details saves that answer so the Python engine sees it too.

const ANSWERS = ["ev", "phev", "combustion"];
const VEHICLE_PRODUCTS = ["car", "bizvehicle"];

/** "Electric" → ev, "Plug-in Hybrid" → phev, "Hybrid", "Petrol", "Diesel" → combustion. Anything else → null. */
export function powertrainFromFuel(fuel) {
  const text = String(fuel ?? "").toLowerCase();
  if (!text) return null;
  if (/plug.?in|phev/.test(text)) return "phev";
  if (/hybrid/.test(text)) return "combustion"; // a hybrid you don't plug in is priced as combustion
  if (/electric|\bbev\b|\bev\b/.test(text)) return "ev";
  if (/petrol|diesel|unleaded|lpg|gas|combustion/.test(text)) return "combustion";
  return null;
}

/** The answer that counts: the customer's choice, else the identified vehicle's fuel type. */
export function effectivePowertrain(state) {
  const chosen = ANSWERS.includes(state?.vehiclePowertrain) ? state.vehiclePowertrain : null;
  const fuel = state?.vehicleFound === true ? state.vehicle?.fuel ?? null : null;
  const detected = powertrainFromFuel(fuel);
  return { value: chosen ?? detected, chosen, detected, fuel, source: chosen ? "customer" : detected ? "vehicle" : null };
}

/** Facts for the Anika agent (catalog facts.json: asset.powertrain, asset.is_green, asset.is_battery_electric). */
export function powertrainFacts(state) {
  if (!VEHICLE_PRODUCTS.includes(state?.loanType)) return {};
  const { value, fuel } = effectivePowertrain(state);
  if (!value) return {};
  const hybrid = value === "combustion" && /hybrid/i.test(fuel ?? "") && !/plug.?in/i.test(fuel ?? "");
  return {
    "asset.powertrain": value === "ev" ? "bev" : value === "phev" ? "phev" : hybrid ? "hybrid" : "combustion",
    "asset.is_green": value === "ev" || value === "phev",
    "asset.is_battery_electric": value === "ev",
  };
}
