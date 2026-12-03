// Risk framework (APRA/ASIC aligned universal controls + Stoik risk appetite), decision
// confidence, and the senior risk officer file note.
import { incomeVerified } from "./facts.mjs";
import { money, pct, round } from "./util.mjs";

function check(ctrl, layer, ok, detail, effect) {
  return { id: ctrl.id, layer, source: ctrl.source, name: ctrl.name, status: ok === null ? "unknown" : ok ? "pass" : "fail",
    effect: effect ?? ctrl.effect, detail };
}

export function universalChecks(D, c, s) {
  const ctrl = Object.fromEntries(D.framework.universal.map((x) => [x.id, x]));
  const consumer = c.applicantType === "consumer";
  const chosen = s.chosen;
  const out = [];
  const blocking = chosen?.pack?.blockingFacts ?? [];
  out.push(check(ctrl.U1, "universal", chosen ? ["approve_in_principle", "conditional"].includes(chosen.pack.status) && !blocking.length : null,
    !chosen ? "no lender chosen" : blocking.length ? `open policy facts: ${blocking.map((b) => b.fact).join(", ")}` : `${chosen.lender} policy evaluated: ${chosen.pack.status.replace(/_/g, " ")}`));
  const verified = incomeVerified(c);
  out.push(check(ctrl.U2, "universal", consumer ? verified : true, !consumer ? "commercial: not applicable" : verified ? "verified" : "pre-assessment; verify before contract"));
  const lowExp = s.living.plausibility.status === "low" && !c.bs;
  out.push(check(ctrl.U3, "universal", !lowExp, `HEM ${money(s.living.hem.indexed)}/month with buffer${c.bs ? ", bank statement spend" : ""}; ${s.living.plausibility.detail}`, lowExp ? "condition" : undefined));
  out.push(check(ctrl.U4, "universal", s.buffers ? s.buffers.rate_buffer_pct > 0 && s.buffers.rate_buffer_pct <= s.buffers.cap_pct : null,
    s.buffers ? `rate +${s.buffers.rate_buffer_pct}%, HEM +${s.buffers.hem_buffer_pct}%, income -${s.buffers.income_buffer_pct}% (cap ${s.buffers.cap_pct}%)` : "no buffer set"));
  const v = [];
  const f = c.f;
  if ((f["bank.gambling_pct_net_monthly"] ?? 0) > 10) v.push("gambling over 10% of net income");
  if ((c.bs?.dishonours_90d ?? f["bank.dishonours_90d"] ?? 0) >= 3) v.push("3+ dishonours in 90 days");
  if (f["credit.hardship_active"]) v.push("hardship arrangement active");
  if (f["bank.salary_advance_90d"]) v.push("salary advance in 90 days");
  if (f["bank.collections_payments"]) v.push("payments to collection agencies");
  if ((f["applicant.age_at_maturity"] ?? 0) > 75 && c.applicantType === "consumer") v.push("age at maturity over 75");
  out.push(check(ctrl.U5, "universal", !v.length, v.length ? v.join(", ") : "none found"));
  out.push(check(ctrl.U6, "universal", true, `${s.risk.version} expert scorecard (approved for pilot); pack pricing model as challenger view`));
  const gaps = [];
  if (!c.creditHeld) gaps.push("no credit file");
  if (s.packError) gaps.push("lender match failed");
  out.push(check(ctrl.U7, "universal", !gaps.length, gaps.length ? gaps.join("; ") : "credit file and lender catalogue responded"));
  out.push(check(ctrl.U8, "universal", true, `inputs, catalogue ${s.catalogFingerprint?.slice(0, 12)}, rules, scores and file note recorded`));
  out.push({ id: "U9", layer: "universal", source: "APRA APS 220", name: "Lender policy currency", status: "fail", effect: "note",
    detail: "Lender policies in the catalogue are draft extractions; an assessor confirms the chosen lender's policy before submission" });
  return out;
}

export function stoikChecks(D, c, s, recent = []) {
  const S = D.framework.stoik, out = [];
  const add = (id, ok, effect, detail) => out.push({ id, layer: "stoik", source: "Stoik risk appetite", name: id, status: ok ? "pass" : "fail", effect, detail });
  add("S1", s.risk.pd <= S.max_auto_approve_pd, "refer", `Auto-approve PD limit ${pct(S.max_auto_approve_pd, 0)}: PD ${pct(s.risk.pd)}`);
  if (c.security === "unsecured") add("S2", (c.amount ?? 0) <= S.max_auto_approve_unsecured_amount, "refer", `Unsecured auto-approve limit ${money(S.max_auto_approve_unsecured_amount)}`);
  const window = recent.slice(-S.portfolio_window).filter((d) => d.outcome === "APPROVE");
  if (window.length >= 20) {
    const cShare = window.filter((d) => d.grade === "C").length / window.length;
    add("S3", !(s.risk.grade === "C" && cShare >= S.grade_c_share_limit), "refer", `Grade C share of recent approvals ${pct(cShare, 0)} (limit ${pct(S.grade_c_share_limit, 0)})`);
    if (s.chosen) {
      const share = window.filter((d) => d.lenderId === s.chosen.lenderId).length / window.length;
      add("S4", share < S.lender_concentration_limit, "note", `${s.chosen.lender} holds ${pct(share, 0)} of recent approvals (limit ${pct(S.lender_concentration_limit, 0)})`);
    }
  } else add("S3", true, "note", `Portfolio limits start after 20 approvals (${window.length} so far)`);
  return out;
}

const band = (x) => (x >= 80 ? "High" : x >= 60 ? "Medium" : "Low");

/** How sure Anika is that a senior assessor with the same file would reach the same decision. */
export function confidence(D, c, s, outcome, hardStop) {
  const drivers = [];
  const statementsOk = !!c.bs || (s.chosen ? s.chosen.bankStatements.likelihood < 0.4 : false);
  const data = (c.creditHeld ? 10 : 0) + (statementsOk ? 10 : 0) + (incomeVerified(c) || c.applicantType === "commercial" ? 5 : 0);
  if (!c.creditHeld) drivers.push("No credit file");
  if (!statementsOk) drivers.push("Bank statements likely needed and not held");
  if (!incomeVerified(c) && c.applicantType === "consumer") drivers.push("Income not verified");

  let margin;
  if (hardStop) margin = 35;
  else {
    const pdPart = Math.min(Math.abs(Math.log(Math.max(s.risk.pd, 1e-4) / D.framework.stoik.max_auto_approve_pd)) / Math.log(6), 1) * 20;
    const svc = s.chosen?.servicing;
    let nsrPart = 7;
    if (svc?.nsr !== null && svc?.nsr !== undefined && svc.basis !== "declaration") nsrPart = Math.min(Math.abs(svc.nsr - (svc.minNsr ?? 1.25)) / 0.5, 1) * 15;
    else if (svc?.basis === "declaration") drivers.push("Serviceability by declaration only");
    margin = pdPart + nsrPart;
    if (pdPart < 8) drivers.push(`PD ${pct(s.risk.pd)} close to the ${pct(D.framework.stoik.max_auto_approve_pd, 0)} approve line`);
    if (svc?.nsr && svc.basis === "personal" && nsrPart < 6) drivers.push(`NSR ${svc.nsr} close to minimum ${svc.minNsr}`);
  }

  const st = s.chosen?.pack.status;
  const rules = hardStop ? 15 : st === "approve_in_principle" ? 15 : st === "conditional" ? 13 : st === "needs_information" ? 6 : st === "refer" ? 4 : 8;
  if (st === "needs_information") drivers.push("Lender policy still needs information");
  if (st === "refer") drivers.push("Lender policy refers this file");

  // Second opinion: the pack's market pricing model PD against Anika's 5Cs PD.
  let model = 12;
  const mpd = s.marketRisk?.pd;
  if (mpd) {
    const ratio = Math.max(mpd, s.risk.pd) / Math.max(Math.min(mpd, s.risk.pd), 1e-4);
    model = ratio <= 2 ? 15 : ratio <= 5 ? 10 : 4;
    if (ratio > 5) drivers.push(`5Cs PD ${pct(s.risk.pd)} and market model PD ${pct(mpd)} disagree`);
  }

  const flags = s.fileNote.red_flags.length + s.framework.filter((x) => x.status === "fail" && x.effect === "refer").length;
  const review = flags === 0 ? 10 : flags === 1 ? 4 : 0;
  if (flags && outcome !== "REFER") drivers.push("Review raised concerns");

  const parts = { data, margin: round(margin, 1), rules, model, review };
  const total = round(Object.values(parts).reduce((a, b) => a + b, 0), 1);
  if (!drivers.length) drivers.push("Complete data, clear margins, no flags");
  return { score: total, band: band(total), parts, max: { data: 25, margin: 35, rules: 15, model: 15, review: 10 }, drivers };
}

/** Deterministic senior risk officer file note. The Python prototype's Claude reviewer can replace it (advisory only). */
export function fileNote(c, s) {
  const strengths = [], weaknesses = [], conditions = [], red_flags = [];
  for (const [k, v] of Object.entries(s.risk.factors)) (v >= 0.75 ? strengths : v < 0.5 ? weaknesses : []).push(`${k[0].toUpperCase() + k.slice(1)} ${v.toFixed(2)} of 1.00`);
  weaknesses.push(...s.risk.reasons);
  const svc = s.chosen?.servicing;
  if (svc?.status === "pass" && svc.basis === "personal") strengths.push(`Services with ${s.chosen.lender}: NSR ${svc.nsr}, surplus ${money(svc.umi)}/month at ${svc.assessmentRatePct}%`);
  if (svc?.basis === "business_cash_flow") (svc.status === "pass" ? strengths : weaknesses).push(`Business cash flow cover ${svc.dscr}x`);
  if (s.undisclosed.length) red_flags.push("Liabilities on the credit file not declared: " + s.undisclosed.join("; "));
  if ((c.f["bank.gambling_pct_net_monthly"] ?? 0) > 5) red_flags.push(`Gambling at ${c.f["bank.gambling_pct_net_monthly"]}% of net income`);
  if (s.living.plausibility.status === "low") conditions.push("Confirm declared living expenses with the applicant (spending model flags them as low)");
  if (c.applicantType === "consumer" && c.f["expenses.declared_monthly"] == null) conditions.push("Capture declared living expenses (servicing used the HEM benchmark)");
  if (c.applicantType === "consumer" && !incomeVerified(c)) conditions.push("Verify income: two recent payslips, or tax return if self employed");
  if (s.chosen) {
    for (const k of s.chosen.pack.conditions ?? []) if (k.type === "document" && !k.received && k.id !== "bank_statements") conditions.push(`Provide ${k.label}`);
    const bsx = s.chosen.bankStatements;
    if (bsx.action === "collect_before_submission") conditions.push(`Collect bank statements before submitting to ${s.chosen.lender}`);
    if (bsx.action === "have_ready") conditions.push(`Have bank statements ready: ${s.chosen.lender} may ask`);
  }
  if (c.security === "secured" && c.category !== "personal") conditions.push("Asset inspection, valuation and PPSR search");
  if ((c.f["application.deposit_amount"] ?? 0) > 0) conditions.push("Sight proof of deposit");
  const summary = `Grade ${s.risk.grade} ${c.applicantType} applicant, 12 month PD ${pct(s.risk.pd)}, 5Cs score ${Math.round(s.risk.score)}/1000. `
    + (s.chosen ? `Best fit ${s.chosen.lender} (${s.chosen.product}) at ${s.chosen.rate}% indicative.` : "No lender fits on the panel.");
  return { author: "template", summary, strengths, weaknesses, conditions: [...new Set(conditions)], red_flags };
}
