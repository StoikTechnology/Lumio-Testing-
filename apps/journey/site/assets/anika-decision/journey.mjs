// Customer journey trace. Follows the pack's journey (customer-journey.json and the product
// taxonomy's journey_sections) for the product the customer picked, records what was captured at
// each step and what is missing, then appends Anika's checks and decision steps so every decision
// shows the whole path from application to lender recommendation.
import { evalWhen, has, money, pct } from "./util.mjs";

const FETCH_LABEL = { bureau: "Credit file (Equifax / illion)", bank_statements: "Bank statements", abr: "ABN lookup (ABR)", vehicle_data: "Vehicle data (NEVDIS / Redbook)" };

export function customerSteps(D, c) {
  const steps = [];
  const product = c.product;
  steps.push({ id: "category", phase: "customer", label: "What do you need finance for?", status: product ? "complete" : "missing",
    detail: product ? `${product.categoryLabel} > ${product.label}` : `Unknown product ${c.f["application.product"]}` });
  if (!product) return steps;
  for (const sid of product.journey_sections ?? []) {
    const sec = D.journey.sections[sid];
    if (!sec) continue;
    const qs = sec.questions.filter((q) => !q.show_when || evalWhen(q.show_when, c.f) === true || has(c.f[q.fact]));
    const required = qs.filter((q) => q.required);
    const answered = qs.filter((q) => has(c.f[q.fact]));
    const missingReq = required.filter((q) => !has(c.f[q.fact]));
    const step = { id: sid, phase: "customer", label: sec.label, answered: answered.length, total: qs.length,
      status: missingReq.length ? (answered.length ? "partial" : "missing") : "complete",
      missing: missingReq.map((q) => q.label), detail: "" };
    if (sec.fetches) {
      step.fetches = sec.fetches.filter((x) => x !== "abr" || c.applicantType === "commercial").filter((x) => x !== "vehicle_data" || c.security === "secured")
        .map((x) => ({ id: x, label: FETCH_LABEL[x] ?? x,
          status: x === "bureau" ? (c.creditHeld ? "received" : "pending") : x === "bank_statements" ? (c.bs ? "received" : "not_supplied") : "pending" }));
    }
    steps.push(step);
  }
  return steps;
}

export function anikaSteps(c, s, decision) {
  const steps = [];
  const r = s.pack;
  steps.push({ id: "living_costs", phase: "anika", label: "Living costs and economy (HEM agent)", status: s.living.plausibility.status === "low" ? "flag" : "pass",
    detail: `HEM ${money(s.living.hem.indexed)}/month (${s.living.hem.household}); `
      + (s.living.spending ? `predicted essentials ${money(s.living.spending.essential)} in ${s.living.spending.regionName}; ` : "")
      + s.living.plausibility.detail });
  steps.push({ id: "match", phase: "anika", label: "Lender policy match (26 lenders)", status: s.rows.length ? "pass" : "flag",
    detail: r ? `${r.coverage?.lendersOfferingProduct ?? 0} lenders offer ${c.product?.label ?? "this product"}: `
      + Object.entries(r.decisionCounts ?? {}).map(([k, v]) => `${v} ${k.replace(/_/g, " ")}`).join(", ") : "Lender match unavailable" });
  const best = s.chosen?.servicing;
  steps.push({ id: "servicing", phase: "anika", label: "Affordability", status: !best ? "flag" : best.status === "pass" || best.status === "declaration" ? "pass" : "flag",
    detail: !best ? "No lender to test against" : best.basis === "personal"
      ? `${s.chosen.lender}: NSR ${best.nsr}, surplus ${money(best.umi)}/month at ${best.assessmentRatePct}% (rate +${s.buffers.rate_buffer_pct}% buffer), living costs ${money(best.livingUsed)} (${best.livingBasis.replace(/_/g, " ")})`
      : best.basis === "business_cash_flow" ? `${s.chosen.lender}: DSCR ${best.dscr}` : best.checks.join("; ") });
  steps.push({ id: "risk", phase: "anika", label: "5Cs credit risk", status: ["A", "B", "C"].includes(s.risk.grade) ? "pass" : "flag",
    detail: `Grade ${s.risk.grade}, PD ${pct(s.risk.pd)}, score ${Math.round(s.risk.score)}/1000` + (s.marketRisk ? `; market model grade ${s.marketRisk.grade}` : "") });
  const fails = s.framework.filter((x) => x.status === "fail" && x.effect !== "note");
  steps.push({ id: "framework", phase: "anika", label: "Risk framework (APRA / ASIC / Stoik)", status: fails.length ? "flag" : "pass",
    detail: fails.length ? fails.map((x) => `${x.id} ${x.name}`).join("; ") : "All controls pass" });
  steps.push({ id: "statements", phase: "anika", label: "Bank statement outlook", status: s.chosen?.bankStatements.action === "collect_before_submission" && !c.bs ? "flag" : "pass",
    detail: s.chosen ? `${s.chosen.lender}: ${s.chosen.bankStatements.policy.replace(/_/g, " ")}, likelihood ${Math.round(100 * s.chosen.bankStatements.likelihood)}%` : "n/a" });
  steps.push({ id: "decision", phase: "anika", label: "Decision", status: decision.outcome === "APPROVE" ? "pass" : "flag",
    detail: `${decision.outcomeLabel} (${decision.daRule}); confidence ${decision.confidence.score} ${decision.confidence.band}` });
  const showLender = s.chosen && decision.outcome !== "DECLINE";
  steps.push({ id: "recommend", phase: "anika", label: "Lender recommendation", status: showLender ? "pass" : "flag",
    detail: showLender ? `${s.chosen.lender} at ${s.chosen.rate}% indicative, ${money(s.chosen.repayment ?? 0)}/month; ${s.alternatives.length} alternative${s.alternatives.length === 1 ? "" : "s"}` : "No lender recommended" });
  return steps;
}
