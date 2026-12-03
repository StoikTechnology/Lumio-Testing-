// Bank statement outlook: will this lender ask for bank statements once it has reviewed the full
// application? Starts from the lender's own documents[] policy in the pack (mandatory,
// conditional with a JSON Logic condition, conditional in words, on request), then adds
// Anika's view of what an assessor would want to see on this file.
import { evalWhen, has, round, varsOf } from "./util.mjs";
import { incomeVerified, selfEmployed } from "./facts.mjs";

// Words in a lender's conditional requirement mapped to the fact that triggers it.
const TEXT_TRIGGERS = [
  [/self[- ]employed/i, (c) => selfEmployed(c), "applicant is self employed"],
  [/centrelink/i, (c) => (c.f["income.centrelink_share_pct"] ?? 0) >= 50 || c.f["employment.type"] === "centrelink", "most income is Centrelink"],
  [/first[- ]time|no active facilities|dormant|thin/i, (c) => !!c.f["credit.is_thin_file"] || (c.f["credit.active_facilities_24m"] ?? 1) === 0, "thin or dormant credit file"],
  [/under 650|scores? (?:below|under)/i, (c) => (c.f["credit.equifax_comprehensive"] ?? 1000) < 650, "credit score under 650"],
  [/payday|sacc/i, (c) => (c.f["credit.payday_enquiries_6m"] ?? 0) > 0 || (c.f["credit.active_payday_loans"] ?? 0) > 0, "payday lending on file"],
  [/payslip/i, (c) => !(c.ev.incomeDocuments ?? []).includes("payslips"), "no payslips supplied"],
  [/deposit|savings/i, (c) => (c.f["application.deposit_amount"] ?? 0) >= 10000 || c.f["applicant.living_situation"] === "renting", "deposit or savings to evidence"],
  [/non-payg|regular .*credits/i, (c) => selfEmployed(c) || c.f["employment.type"] === "contract", "income is not PAYG"],
  [/child support/i, (c) => (c.f["income.other_sources"] ?? []).some((s) => s.income_type === "child_support"), "child support income"],
  [/new to/i, () => true, "applicant is new to the lender"],
];

function policyView(c, product) {
  const docs = (product?.documents ?? []).filter((d) => d.document === "bank_statements");
  if (!docs.length) return { policy: "not_stated", base: 0.15, reasons: ["Lender policy does not list bank statements"] };
  const mandatory = docs.find((d) => d.requirement === "mandatory" && !d.when);
  if (mandatory) return { policy: "required", base: 1, reasons: [`Policy: ${mandatory.detail ?? "bank statements mandatory"}`] };
  let base = 0, reasons = [], policy = "conditional";
  for (const d of docs) {
    const short = (d.detail ?? "").slice(0, 140);
    if (d.when) {
      const hit = evalWhen(d.when, c.f);
      if (hit === true) { base = Math.max(base, d.requirement === "on_request" ? 0.6 : 0.95); reasons.push(`Condition met: ${short}`); }
      else if (hit === null) { base = Math.max(base, 0.45); reasons.push(`Depends on ${[...varsOf(d.when)].filter((v) => !has(c.f[v])).join(", ")}: ${short}`); }
      continue;
    }
    const trig = TEXT_TRIGGERS.find(([re]) => re.test(d.detail ?? ""));
    if (trig) {
      const on = trig[1](c);
      if (on) { base = Math.max(base, d.requirement === "on_request" ? 0.55 : 0.85); reasons.push(`Applies (${trig[2]}): ${short}`); }
      else { base = Math.max(base, 0.1); }
    } else {
      base = Math.max(base, d.requirement === "on_request" ? 0.25 : 0.35);
      reasons.push(`${d.requirement === "on_request" ? "On request" : "Conditional"}: ${short}`);
    }
  }
  if (docs.every((d) => d.requirement === "on_request")) policy = "on_request";
  return { policy, base, reasons };
}

/** Anika's own triggers: what a senior assessor would want to see on this file. */
export function anikaTriggers(c, ctx) {
  const t = [];
  if (ctx.living?.plausibility?.status === "low") t.push([0.25, "Declared living costs look low against predicted essentials"]);
  if (ctx.undisclosed?.length) t.push([0.25, "Credit file shows debts not declared in the application"]);
  if (selfEmployed(c)) t.push([0.2, "Self employed income"]);
  if (c.f["credit.is_thin_file"]) t.push([0.2, "Thin credit file"]);
  if (["C", "D", "E"].includes(ctx.grade)) t.push([0.15, `Risk grade ${ctx.grade}`]);
  if (!incomeVerified(c) && (c.amount ?? 0) > 50000) t.push([0.15, "Loan over $50,000 with income not yet verified"]);
  if ((c.f["bank.gambling_pct_net_monthly"] ?? 0) > 5) t.push([0.2, "Gambling spend noted"]);
  if (ctx.servicing?.status === "marginal") t.push([0.2, "Serviceability is marginal"]);
  return t;
}

export function outlook(c, row, product, ctx) {
  const pv = policyView(c, product);
  const triggers = anikaTriggers(c, ctx);
  let likelihood = pv.base;
  if (pv.policy !== "required") for (const [w] of triggers) likelihood = likelihood + (1 - likelihood) * w;
  likelihood = round(Math.min(pv.policy === "required" ? 1 : 0.95, likelihood), 2);
  const held = !!c.bs;
  const action = held ? "held" : pv.policy === "required" ? "collect_before_submission" : likelihood >= 0.7 ? "collect_before_submission"
    : likelihood >= 0.4 ? "have_ready" : "none";
  return {
    lenderId: row.lenderId, productId: row.productId, policy: pv.policy, likelihood, action, held,
    reasons: [...pv.reasons, ...triggers.map(([, r]) => `Anika: ${r}`)].slice(0, 6),
  };
}

export const ACTION_TEXT = {
  held: "Statements held", none: "Not expected", have_ready: "May be asked: have ready", collect_before_submission: "Collect before submission",
};
