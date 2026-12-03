// Application intake: the developer pack's flat facts plus the evidence Anika holds.
import { has, round } from "./util.mjs";

export const VARIABLE_INCOME = new Set(["overtime", "bonus", "commission", "rental", "investment", "self_employed", "business"]);
export const UNTAXED_INCOME = new Set(["centrelink", "family_tax_benefit", "child_support"]);

export function productById(D, id) {
  for (const c of D.taxonomy.categories) for (const p of c.products) if (p.id === id) return { ...p, category: c.id, categoryLabel: c.label };
  return null;
}

/**
 * app = { id, label, facts: {flat pack facts}, evidence: {creditFile, bankStatements, incomeDocuments, business, verified} }
 * Returns the case context every Anika layer reads.
 */
export function prepare(app, D, asOf) {
  const f = { ...app.facts };
  const product = productById(D, f["application.product"]);
  if (product) for (const [k, v] of Object.entries(product.sets_facts ?? {})) if (!has(f[k])) f[k] = v;
  const year = Number(asOf.slice(0, 4));
  if (has(f["asset.build_year"]) && !has(f["asset.age_at_start_years"])) f["asset.age_at_start_years"] = year - f["asset.build_year"];
  const term = f["application.term_months"];
  if (has(f["asset.age_at_start_years"]) && has(term) && !has(f["asset.age_at_end_years"])) f["asset.age_at_end_years"] = round(f["asset.age_at_start_years"] + term / 12, 1);
  const value = f["asset.value"] ?? f["asset.purchase_price"];
  const amount = f["application.loan_amount"];
  if (has(value) && has(amount) && !has(f["asset.lvr_pct"])) f["asset.lvr_pct"] = round((100 * amount) / value, 1);
  if (has(value) && has(f["application.deposit_amount"]) && !has(f["application.deposit_pct"])) f["application.deposit_pct"] = round((100 * f["application.deposit_amount"]) / value, 1);
  if (has(f["applicant.age"]) && has(term) && !has(f["applicant.age_at_maturity"])) f["applicant.age_at_maturity"] = round(f["applicant.age"] + term / 12, 1);
  if (has(f["credit.file_age_months"]) && !has(f["credit.is_thin_file"])) f["credit.is_thin_file"] = f["credit.file_age_months"] < 24;

  const ev = app.evidence ?? {};
  const category = f["application.category"] ?? product?.category;
  const applicantType = category === "commercial" ? "commercial" : "consumer";
  const security = f["application.security"] ?? product?.security ?? "secured";
  const bs = ev.bankStatements?.held ? ev.bankStatements : null;
  const creditHeld = ev.creditFile?.held ?? CREDIT_SCORE_KEYS.some((k) => has(f[k]));

  return {
    id: app.id, label: app.label ?? app.id, asOf, f, ev, product, category, applicantType, security, bs, creditHeld,
    amount, term, value, couple: ["married", "de_facto"].includes(f["applicant.relationship_status"]) || (f["application.applicant_count"] ?? 1) > 1,
    dependants: f["applicant.dependants"] ?? 0,
  };
}

export const CREDIT_SCORE_KEYS = ["credit.equifax_comprehensive", "credit.equifax_one_score", "credit.equifax_consumer_only", "credit.illion_score",
  "credit.experian_score", "business.director_min_score"];

/** Gross income by earner and source, annual. */
export function incomeStreams(c) {
  const f = c.f;
  const streams = [];
  const empType = f["employment.type"];
  const main = f["income.employment_gross_annual"] ?? f["income.gross_annual"];
  if (has(main)) {
    const cl = empType === "centrelink" ? 100 : f["income.centrelink_share_pct"] ?? 0;
    const type = empType === "self_employed" ? "self_employed" : "salary";
    if (cl < 100) streams.push({ earner: "applicant", type, annual: (main * (100 - cl)) / 100 });
    if (cl > 0) streams.push({ earner: "applicant", type: "centrelink", annual: (main * cl) / 100 });
  }
  for (const s of f["income.other_sources"] ?? []) streams.push({ earner: "applicant", type: s.income_type ?? s.type ?? "other", annual: s.amount_annual ?? s.annual ?? 0 });
  if (has(f["income.partner_gross_annual"])) streams.push({ earner: "partner", type: "salary", annual: f["income.partner_gross_annual"] });
  return streams;
}

export const grossAnnual = (c) => incomeStreams(c).reduce((s, x) => s + x.annual, 0);

export function variableShare(c) {
  const streams = incomeStreams(c);
  const total = streams.reduce((s, x) => s + x.annual, 0) || 1;
  return streams.filter((x) => VARIABLE_INCOME.has(x.type)).reduce((s, x) => s + x.annual, 0) / total;
}

export function incomeVerified(c) {
  return !!c.bs || (c.ev.incomeDocuments ?? []).some((d) => ["payslips", "tax_return", "bas", "accountant_letter", "financials"].includes(d));
}

export const selfEmployed = (c) => c.f["employment.type"] === "self_employed" || c.f["business.entity_type"] === "sole_trader";

/** Declared liabilities merged with the credit file. Returns { items, undisclosed }. */
export function liabilities(c) {
  const key = (l) => `${l.type}|${(l.lender ?? "").toLowerCase()}`;
  const merged = new Map((c.f["liabilities.list"] ?? []).map((l) => [key(l), { ...l, source: "declared" }]));
  const undisclosed = [];
  for (const l of c.ev.creditFile?.liabilities ?? []) {
    if (!merged.has(key(l))) {
      merged.set(key(l), { ...l, source: "credit_file" });
      undisclosed.push(`${l.type.replace(/_/g, " ")} with ${l.lender ?? "unknown lender"}`);
    }
  }
  return { items: [...merged.values()], undisclosed };
}
