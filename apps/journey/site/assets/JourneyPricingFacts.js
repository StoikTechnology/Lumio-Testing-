// Pricing facts the journey asks for so a lender's own price can be worked out, shared by Anika Live (the rail) and
// mirrored by the server engine (app/engine/lender_metrix/unified.py: to_facts, commercial_leaf). Keep the two in step:
// tests in the developer pack compare them scenario by scenario.
//
// What each answer feeds:
//   equipmentType  → asset.type (and which product: light, medium or heavy vehicle; primary, secondary or tertiary equipment)
//   gvmTonnes      → asset.gvm_tonnes (trucks and buses route by GVM: light ≤ 4.5 t, medium ≤ 8 t, heavy above)
//   equipmentYear  → asset.build_year, asset.age_at_start_years, asset.age_at_end_years
//   securityVehicle (secured personal loan) → asset.type, build year and age, make, powertrain, value
//   purchase price and deposit → asset.purchase_price, application.deposit_pct

export const EQUIPMENT_TYPES = {
  primary: [
    { id: "light_commercial", label: "Ute, van or light truck" }, { id: "car", label: "Car" },
    { id: "truck", label: "Truck" }, { id: "prime_mover", label: "Prime mover" }, { id: "trailer", label: "Trailer" },
    { id: "bus", label: "Bus" }, { id: "yellow_goods", label: "Earthmoving (yellow goods)" },
    { id: "agricultural", label: "Agricultural machinery" }, { id: "materials_handling", label: "Forklift or materials handling" },
    { id: "access_equipment", label: "Access equipment (EWP, scissor lift)" },
  ],
  secondary: [
    { id: "plant_machinery", label: "Fixed plant and machinery" }, { id: "manufacturing", label: "Manufacturing, CNC, wood or metal work" },
    { id: "medical", label: "Medical or dental" }, { id: "printing", label: "Printing" },
  ],
  tertiary: [
    { id: "it_office", label: "IT and office equipment" }, { id: "fit_out", label: "Shop or office fit-out" },
    { id: "solar", label: "Solar" }, { id: "refrigeration", label: "Refrigeration" }, { id: "catering", label: "Catering or hospitality" },
    { id: "scaffolding_fencing", label: "Scaffolding or fencing" }, { id: "gym", label: "Gym equipment" },
    { id: "other_equipment", label: "Something else" },
  ],
};
const ALL_TYPES = new Set(Object.values(EQUIPMENT_TYPES).flat().map(t => t.id));
const TYPE_LEAF = {};
for (const t of EQUIPMENT_TYPES.secondary) TYPE_LEAF[t.id] = "commercial.equipment.secondary";
for (const t of EQUIPMENT_TYPES.tertiary) TYPE_LEAF[t.id] = "commercial.equipment.tertiary";
for (const id of ["yellow_goods", "agricultural", "materials_handling", "access_equipment"]) TYPE_LEAF[id] = "commercial.equipment.primary";

/** The asset types offered for a business loan: vehicles for a business vehicle, else the chosen class. */
export function equipmentTypesFor(state) {
  if (state?.loanType === "bizvehicle") return EQUIPMENT_TYPES.primary.slice(0, 6);
  return EQUIPMENT_TYPES[state?.equipmentClass] ?? [];
}

/** GVM matters for trucks and buses (it picks light, medium or heavy). */
export const needsGvm = state => ["truck", "bus"].includes(state?.equipmentType);

const n = v => {
  if (v == null || String(v).trim() === "") return null;
  const x = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(x) ? x : null;
};

/** Business vehicle or equipment → taxonomy product. Mirrors unified.py commercial_leaf(). */
export function commercialProduct(state) {
  const cls = ["primary", "secondary", "tertiary"].includes(state?.equipmentClass) ? state.equipmentClass : null;
  const type = ALL_TYPES.has(state?.equipmentType) ? state.equipmentType : null;
  const gvm = n(state?.gvmTonnes);
  if (type === "prime_mover" || type === "trailer") return "commercial.vehicle.heavy";
  if (type === "truck" || type === "bus") {
    if (gvm !== null && gvm > 8) return "commercial.vehicle.heavy";
    if (gvm !== null && gvm > 4.5) return "commercial.vehicle.medium";
    return type === "truck" ? "commercial.vehicle.light" : "commercial.vehicle.medium";
  }
  if (type === "car" || type === "light_commercial") return "commercial.vehicle.light";
  if (state?.loanType === "bizvehicle" && (!cls || cls === "primary")) return cls ? "commercial.vehicle.light" : null;
  if (type && TYPE_LEAF[type]) return TYPE_LEAF[type];
  return cls ? `commercial.equipment.${cls}` : null;
}

const fuelPowertrain = fuel => {
  const t = String(fuel ?? "").toLowerCase();
  if (!t) return null;
  if (/plug.?in|phev/.test(t)) return "phev";
  if (/hybrid/.test(t)) return "hybrid";
  if (/electric|\bbev\b|\bev\b/.test(t)) return "bev";
  if (/petrol|diesel|unleaded|lpg|gas/.test(t)) return "combustion";
  return null;
};

const EXPERIAN_ANCHORS = [[0, 0], [460, 300], [661, 500], [735, 700], [853, 800], [1200, 1200]];
function experianFromEquifax(score) {
  const x = Math.max(0, Math.min(1200, score));
  for (let i = 0; i < EXPERIAN_ANCHORS.length - 1; i++) {
    const [x0, y0] = EXPERIAN_ANCHORS[i], [x1, y1] = EXPERIAN_ANCHORS[i + 1];
    if (x <= x1) return Math.round(y0 + (x - x0) * (y1 - y0) / (x1 - x0));
  }
  return 1200;
}

/** Facts for the asset and loan shape that the rest of the fact builders don't cover. */
export function assetPricingFacts(state, loan = {}, now = new Date()) {
  const f = {};
  const set = (k, v) => { if (v !== null && v !== undefined && !(typeof v === "number" && !Number.isFinite(v))) f[k] = v; };
  const year = now.getUTCFullYear();
  const term = loan.termMonths > 0 ? loan.termMonths : null;
  const age = by => {
    if (!(by >= 1900 && by <= year)) return;
    set("asset.build_year", by);
    set("asset.age_at_start_years", year - by);
    if (term) set("asset.age_at_end_years", year - by + term / 12);
  };
  const business = ["bizvehicle", "equipment"].includes(state?.loanType);
  const assetLoan = business || ["car", "caravan", "motorhome", "motorbike"].includes(state?.loanType);
  const securedPersonal = state?.loanType === "personal" && state?.securityType === "secured";

  set("application.security", assetLoan || securedPersonal ? "secured" : state?.loanType ? "unsecured" : null);
  set("application.rate_type", state?.loanType ? "fixed" : null); // every journey quote is a fixed rate
  if (assetLoan && loan.purchasePrice > 0) set("asset.value", Math.round(loan.purchasePrice));
  const score = n(state?.bureauScore);
  // One comprehensive Equifax pull: lenders reading the consumer-only (Veda) score get the same number, as on the server
  if (score !== null && score >= 0 && score <= 1200) {
    set("credit.equifax_consumer_only", Math.round(score));
    // Experian estimated from the Equifax score through the published band edges (bureau-1.0), flagged as estimated so
    // the agent converts from the score actually pulled. Same as unified.py _experian_from_equifax.
    set("credit.experian_score", experianFromEquifax(score));
    set("credit.experian_score_estimated", true);
    set("credit.experian_score_scale", 1200);
  }
  if (assetLoan && loan.purchasePrice > 0) {
    set("application.deposit_pct", Math.round((loan.depositAmount ?? 0) / loan.purchasePrice * 1000) / 10);
  }
  // Licence class isn't asked: a full licence is assumed for consumer vehicle loans, as on the server (stated as an assumption)
  if (["car", "motorbike", "caravan", "motorhome"].includes(state?.loanType)) set("applicant.licence_type", "full");
  if (state?.vehicleFound === true && state.vehicle?.make) set("asset.make", String(state.vehicle.make).trim().toLowerCase());

  if (business) {
    if (ALL_TYPES.has(state.equipmentType)) set("asset.type", state.equipmentType);
    else if (state.loanType === "bizvehicle") set("asset.type", "light_commercial");
    const gvm = n(state.gvmTonnes);
    if (gvm > 0) set("asset.gvm_tonnes", gvm);
    if (state.vehicleFound !== true) age(n(state.equipmentYear));
  }

  if (securedPersonal) {
    const sv = state.securityVehicle ?? {};
    set("asset.type", state.securityAssetType === "caravan" ? "caravan" : "car");
    age(n(sv.year));
    if (sv.make) set("asset.make", String(sv.make).trim().toLowerCase());
    const pt = fuelPowertrain(sv.fuel ?? sv.fuelType);
    if (pt) {
      set("asset.powertrain", pt);
      set("asset.is_green", pt === "bev" || pt === "phev");
      set("asset.is_battery_electric", pt === "bev");
    }
    const value = n(sv.estValue ?? sv.marketValue ?? sv.value);
    if (value > 0) set("asset.value", Math.round(value));
  }
  return f;
}

const ENTITY = { company: "company", trust: "trust", sole: "sole_trader", partnership: "partnership" };
const monthsSince = (iso, now) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime()) || d > now) return null;
  return (now.getUTCFullYear() - d.getUTCFullYear()) * 12 + now.getUTCMonth() - d.getUTCMonth() - Number(now.getUTCDate() < d.getUTCDate());
};

/**
 * Business facts for commercial loans. Mirrors unified.py to_facts (business branch) and engine/business.py
 * build_business_profile: property backing comes from a guarantor director who owns property (the applicant director's
 * own living status, or the journey's director property question), documentation level from whether financials are in,
 * trading time from years trading (else ABN age), and the director score from the credit check (else the declared
 * director indications).
 */
export function businessPricingFacts(state, now = new Date()) {
  if (!["bizvehicle", "equipment", "bizunsecured"].includes(state?.loanType)) return {};
  const f = {};
  const set = (k, v) => { if (v !== null && v !== undefined && v !== "" && !(typeof v === "number" && !Number.isFinite(v))) f[k] = v; };
  const b = state.business ?? {};
  const fin = state.businessFinancials ?? {};
  const abn = monthsSince(b.abnRegisteredFrom, now);
  set("business.abn_months", abn);
  if (b.abnRegisteredFrom) set("business.gst_months", b.gstRegistered === true ? monthsSince(b.gstRegisteredFrom, now) ?? 0 : 0);
  set("business.entity_type", ENTITY[b.structure] ?? null);
  set("business.industry", b.industry || null);
  const guarantors = (state.directors ?? []).filter(d => d.guarantor);
  const applicantOwns = ["mortgage", "owner"].includes(state.livingStatus) || !!state.assets?.realestate;
  const owns = guarantors.some(d => d.isApplicant ? applicantOwns : d.invite?.summary?.homeowner === true)
    || state.directorPropertyOwner === true;
  set("business.property_backed", owns);
  const turnover = n(fin.turnover);
  const provided = turnover > 0 && fin.netProfit !== "" && fin.netProfit != null;
  set("business.doc_level", provided ? "full_doc" : "low_doc");
  const years = n(fin.yearsTrading);
  set("business.trading_months", years > 0 ? years * 12 : abn);
  if (fin.atoDebt != null && fin.atoDebt !== "") {
    set("business.ato_debt", (n(fin.atoDebt) ?? 0) > 0);
    set("business.ato_payment_arrangement", !!fin.atoPlan);
  }
  set("business.has_asset_finance_reference", (state.businessLiabilities ?? []).some(li => li.type === "equipment"));
  const score = n(state.bureauScore);
  if (score !== null && score >= 0 && score <= 1200) {
    set("business.director_min_score", Math.round(score));
    set("business.additional_director_min_score", Math.round(score));
  }
  return f;
}
