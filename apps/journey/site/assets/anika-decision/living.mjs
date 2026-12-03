// Living cost agent: HEM benchmark for servicing, and the spending prediction model as a
// plausibility check on what the applicant declared.
//
// The spending model follows the Melbourne Institute HEM split (absolute basics vs discretionary
// basics) with ABS postcode regions. Under ASIC RG 209 it is used ONLY to test whether declared
// expenses look plausible. It never prefills, reduces or replaces declared expenses and is never
// used in servicing. HEM (PLACEHOLDER table) and each lender's own benchmark are the servicing floors.
import { grossAnnual } from "./facts.mjs";
import { has, money, round } from "./util.mjs";

export function regionFor(D, postcode) {
  if (!has(postcode)) return { region: null, regions: [], note: "No residential postcode yet" };
  const list = D.spending.postcode_regions[String(postcode).padStart(4, "0")] ?? [];
  if (!list.length) return { region: null, regions: [], note: `Postcode ${postcode} not in the ABS 2026 postal area file` };
  // A postcode that crosses regions takes the costlier one until the address confirms it (conservative).
  const region = list.length === 1 ? list[0]
    : [...list].sort((a, b) => D.spending.location_factor[b] - D.spending.location_factor[a])[0];
  return {
    region, regions: list, name: D.spending.region_names[region], metro: region[1] === "G" || region === "8ACTE",
    note: list.length > 1 ? `Postcode crosses ${list.length} regions; using the costlier until the address is confirmed` : null,
  };
}

/** Port of the Anika spending prediction model (anika-spending-model-illustrative-2026.11). */
export function predictSpending(D, region, income, household, deps) {
  const CFG = D.spending;
  const ref = CFG.reference_income_aud[household] + CFG.reference_income_aud.per_dependant * deps;
  const raw = income / ref;
  const ratio = Math.min(CFG.income_ratio_cap, Math.max(CFG.income_ratio_floor, raw));
  const loc = CFG.location_factor[region];
  const adult = CFG.adult_base_monthly_aud[household];
  const st = CFG.child_increment_monthly_aud;
  let child = 0;
  for (let i = 0; i < deps; i++) child += st[Math.min(i, st.length - 1)];
  const rows = CFG.categories.map((c) => {
    const base = (adult * c.adult_share + child * c.child_share) * loc;
    return { id: c.id, name: c.name, group: c.group, amount: round(base * ratio ** c.elasticity), reference: round(base) };
  });
  const sum = (g) => round(rows.filter((r) => r.group === g).reduce((s, r) => s + r.amount, 0));
  const tier = CFG.income_tiers.find((t) => t.ratio_below === null || ratio < t.ratio_below);
  return {
    version: CFG.version, region, regionName: CFG.region_names[region], locationFactor: loc, incomeRatio: round(ratio, 2),
    essential: sum("essential"), discretionary: sum("discretionary"), total: round(sum("essential") + sum("discretionary")),
    tier: tier.label, outsideRange: raw < CFG.income_ratio_floor || raw > CFG.income_ratio_cap, categories: rows,
    declaredOnly: CFG.declared_only.map((d) => d.name),
  };
}

/** HEM agent: benchmark, CPI indexation and macro stress. PLACEHOLDER table, not the licensed Melbourne Institute HEM. */
export function hemBenchmark(D, c, metro) {
  const T = D.hem, E = D.economic;
  const rel = c.couple ? "couple" : "single";
  const deps = Math.min(c.dependants, T.max_dependants_counted);
  const gross = grossAnnual(c);
  const band = T.income_band_multipliers.find((b) => b.max_gross_annual === null || gross <= b.max_gross_annual);
  let base = (T.base_monthly[rel] + deps * T.per_dependant_monthly) * band.multiplier;
  if (metro === false) base *= T.regional_multiplier;
  const indexed = base * E.cpi_factor_since_hem_release;
  const th = E.stress_thresholds;
  const stressDrivers = ["cpi_annual_pct", "unemployment_pct", "cash_rate_pct"].filter((k) => E[k] >= th[k]);
  return {
    table: T.table_release, household: `${rel}, ${deps} dependant${deps === 1 ? "" : "s"}, ${metro === false ? "regional" : "metro"}`,
    base: round(base), indexed: round(indexed), cpiFactor: E.cpi_factor_since_hem_release, macroStress: stressDrivers.length > 0,
    stressDrivers, macroRateBufferPct: stressDrivers.length ? E.stress_extra_buffer_pct : 0,
    economy: { asOf: E.as_of, cashRate: E.cash_rate_pct, cpi: E.cpi_annual_pct, unemployment: E.unemployment_pct },
  };
}

export function livingCosts(D, c) {
  const reg = regionFor(D, c.f["applicant.postcode"]);
  const hem = hemBenchmark(D, c, reg.region ? reg.metro : undefined);
  const gross = grossAnnual(c);
  let spending = null;
  let plausibility = { status: "unknown", detail: "Needs postcode, income and declared expenses" };
  if (reg.region && gross > 0) {
    spending = predictSpending(D, reg.region, gross, c.couple ? "couple" : "single", c.dependants);
    const declared = c.f["expenses.declared_monthly"];
    if (has(declared)) {
      const ratio = declared / spending.essential;
      const low = ratio < D.policy.spending_plausibility.low_ratio;
      plausibility = {
        status: low ? "low" : "plausible", ratio: round(ratio, 2),
        detail: low
          ? `Declared living costs of ${money(declared)} are ${Math.round((1 - ratio) * 100)}% below predicted essentials of ${money(spending.essential)} for this household in ${spending.regionName}. Ask the applicant to confirm; do not change the figure.`
          : `Declared living costs are consistent with predicted essentials of ${money(spending.essential)} for ${spending.regionName}.`,
      };
    }
  }
  return { region: reg, hem, spending, plausibility };
}
