// Anika decision super agent on the developer pack's lender catalogue (26 lenders, 62 products).
//
// Pipeline for one application:
//   1. intake          pack facts + evidence, product from the taxonomy, mandate check
//   2. living costs    HEM agent (servicing floor) + spending prediction (plausibility only)
//   3. lender match    pack recommend(): policy rules, probing, pricing and customer-first ranking
//   4. affordability   per lender, using each lender's servicing policy, two passes for the buffers
//   5. 5Cs risk        universal grade and PD; pack market model as a second opinion
//   6. statements      bank statement outlook per lender from its documents[] policy + Anika triggers
//   7. framework       APRA/ASIC-aligned universal controls + Stoik risk appetite
//   8. decision        delegated authority matrix ($100k), confidence score, conditions
//   9. journey         the whole path, customer steps then Anika steps, on every decision
//
// Rules decide, models score, the LLM (optional, Python prototype) only explains.
import { recommend, AGENT_VERSION, catalog } from "./pack.mjs";
import D0 from "./data.gen.mjs";
import { prepare } from "./facts.mjs";
import { livingCosts } from "./living.mjs";
import { assess } from "./servicing.mjs";
import { score5Cs, computeBuffers, maxBuffers } from "./risk.mjs";
import { outlook } from "./bank_statements.mjs";
import { universalChecks, stoikChecks, confidence, fileNote } from "./governance.mjs";
import { customerSteps, anikaSteps } from "./journey.mjs";
import { has, money, pct } from "./util.mjs";

export const ANIKA_VERSION = "anika-0.3";
const PRODUCTS = new Map();
for (const p of catalog.policies) for (const q of p.products) PRODUCTS.set(q.product_id, { ...q, lenderId: p.lender.lender_id, policyStatus: p.version?.status });

const STATUS_GROUP = { approve_in_principle: 0, conditional: 0, needs_information: 1, refer: 2, decline: 9 };
const SVC_ORDER = { pass: 0, declaration: 1, marginal: 2, unknown: 3, fail: 4 };
export const OUTCOME_LABEL = { APPROVE: "Approve in principle", REFER: "Refer to credit", DECLINE: "Decline" };

function bestServicing(rows) {
  const live = rows.filter((r) => r.pack.status !== "decline" && r.servicing);
  return live.sort((a, b) => SVC_ORDER[a.servicing.status] - SVC_ORDER[b.servicing.status] || (b.servicing.nsr ?? 0) - (a.servicing.nsr ?? 0))[0]?.servicing ?? null;
}

/** Inputs a "does not service" decline must rest on. Missing any of them makes it a referral, not a decline. */
function servicingGaps(c) {
  const f = c.f, gaps = [];
  if (c.applicantType === "commercial" && !(f["income.gross_annual"] > 0)) {
    if (!has(c.ev.business?.net_profit_annual)) gaps.push("business net profit or financials");
    return gaps;
  }
  if (!has(f["income.gross_annual"]) && !has(f["income.net_monthly"])) gaps.push("income");
  if (!has(f["expenses.declared_monthly"]) && !has(c.bs?.observed_monthly_expenses)) gaps.push("declared living expenses");
  if (!has(f["expenses.housing_monthly"]) && !["own_outright", "mortgage"].includes(f["applicant.living_situation"])) gaps.push("rent or board");
  if (!has(f["liabilities.list"]) && !c.ev.creditFile?.liabilities) gaps.push("existing debts");
  return gaps;
}

function hardKnockouts(D, c) {
  const k = D.policy.hard_knockouts, f = c.f, out = [];
  if ((f["applicant.age"] ?? 99) < k.min_age) out.push(`Applicant under ${k.min_age}`);
  if (f["credit.bankruptcy_ever"] && (f["credit.years_since_bankruptcy"] ?? 0) < k.undischarged_bankruptcy_years)
    out.push(`Bankruptcy within ${k.undischarged_bankruptcy_years} years (treated as undischarged)`);
  if (c.ev.creditFile?.fraud_flag) out.push("Fraud flag on credit file");
  return out;
}

export function decide(app, { asOf = "2026-12-01", recent = [], preference = "balanced", calibration = null, data = D0 } = {}) {
  const D = data;
  const c = prepare(app, D, asOf);
  const living = livingCosts(D, c);
  const s = { living, rows: [], chosen: null, alternatives: [], undisclosed: [], packError: null };
  const inMandate = D.policy.mandate.in_scope_products.includes(c.f["application.product"]);

  // 3. lender match on the real catalogue
  let r = null;
  if (inMandate) {
    try {
      r = recommend({ customer: c.f, lenderFacts: app.lenderFacts ?? {}, asOf, preference, calibration,
        evidence: { verified: !!app.evidence?.verified } });
    } catch (e) { s.packError = String(e?.message ?? e); }
  }
  s.pack = r;
  s.catalogFingerprint = r?.catalogFingerprint ?? catalog.catalogFingerprint;
  if (r?.redirectedFrom) c.redirectedFrom = r.redirectedFrom;
  const mp = r?.pricingModel;
  s.marketRisk = mp ? { version: mp.version, grade: mp.grade, pd: mp.probabilityOfDefault, riskIndex: mp.riskIndex, marketRate: mp.marketRate } : null;

  s.rows = (r?.lenders ?? []).map((l) => ({
    lenderId: l.lenderId, lender: l.lender, productId: l.productId, product: l.product, logo: l.logoAsset ?? l.logo?.url,
    segment: l.segment, policyVersion: l.policyVersion, policyStatus: l.policyStatus,
    pack: { status: l.decision.status, why: l.decision.why, outlook: l.outlook?.score, outlookBand: l.outlook?.band, outlookDrivers: l.outlook?.drivers ?? [],
      blockingFacts: l.blockingFacts ?? [], conditions: l.conditions ?? [], referrals: l.referrals ?? [], rankScore: l.rankScore ?? null },
    rate: l.pricing?.rate ?? null, rateMethod: l.pricing?.method, rateCertainty: l.pricing?.certainty, comparisonRate: l.pricing?.comparisonRate ?? null,
    repayment: l.pricing?.monthlyRepayment ?? null, totalCost: l.pricing?.totalCost ?? null, brokerFee: l.pricing?.brokerFee ?? null,
    pricingRaw: l.pricing, sources: (l.sources ?? []).map((x) => x.title),
  }));

  // 4-5. two-pass affordability and 5Cs: first at the buffer cap, then at the preliminary grade's buffers
  const live = s.rows.filter((x) => x.pack.status !== "decline");
  const runServicing = (buf) => live.forEach((x) => { x.servicing = assess(D, c, { ...x, pricing: x.pricingRaw }, PRODUCTS.get(x.productId), living, buf); });
  runServicing(maxBuffers(D));
  const prelim = score5Cs(D, c, bestServicing(s.rows), living.hem.macroStress);
  s.buffers = computeBuffers(D, c, living.hem, prelim.grade);
  runServicing(s.buffers);
  s.risk = score5Cs(D, c, bestServicing(s.rows), living.hem.macroStress);
  s.risk.preliminaryGrade = prelim.grade;
  s.undisclosed = live[0]?.servicing?.undisclosed ?? [];

  // 6. bank statement outlook per lender
  for (const x of live) x.bankStatements = outlook(c, x, PRODUCTS.get(x.productId), { living, undisclosed: s.undisclosed, grade: s.risk.grade, servicing: x.servicing });

  // choose: lender policy status first, then serviceability, then the pack's customer-first rank score.
  // Without statements held, a lender that will want them gives way to a close alternative that will not.
  // If the customer has refused to share statements, lenders that will need them move behind those that will not.
  const noStatements = !c.bs;
  const refused = c.f["consent.bank_statements"] === false;
  const wantsStatements = (x) => noStatements && x.bankStatements.likelihood >= 0.7;
  const adj = (x) => (x.pack.rankScore ?? 0) - (wantsStatements(x) ? 0.05 : 0) - (x.servicing.status === "marginal" ? 0.05 : 0);
  const candidates = live.filter((x) => !["fail", "unknown"].includes(x.servicing.status))
    .sort((a, b) => STATUS_GROUP[a.pack.status] - STATUS_GROUP[b.pack.status]
      || (refused ? wantsStatements(a) - wantsStatements(b) : 0) || adj(b) - adj(a));
  candidates.forEach((x, i) => { x.anikaRank = i + 1; });
  s.chosen = candidates[0] ?? null;
  s.alternatives = candidates.slice(1, 4);
  s.statementsTradeOff = null;
  if (refused && s.chosen) {
    const cheaper = candidates.find((x) => wantsStatements(x) && x.rate !== null && s.chosen.rate !== null && x.rate < s.chosen.rate - 0.25);
    if (cheaper) s.statementsTradeOff = `${cheaper.lender} is ${(s.chosen.rate - cheaper.rate).toFixed(2)}% p.a. cheaper (${cheaper.rate}%) but will need bank statements. Ask the customer whether they will share them.`;
  }

  // 7. framework and file note
  s.fileNote = fileNote(c, s);
  s.framework = [...universalChecks(D, c, s), ...stoikChecks(D, c, s, recent)];

  // 8. delegated authority matrix
  const knock = hardKnockouts(D, c);
  const reasons = [];
  let outcome, daRule;
  const da = D.policy.delegated_authority;
  // U1 (lender policy not fully evaluated) is answered by R10 with the questions to ask.
  const frameworkRefer = s.framework.filter((x) => x.status === "fail" && x.effect === "refer" && x.id !== "U1");
  if (!inMandate) { outcome = "REFER"; daRule = "R1 outside Anika mandate"; reasons.push(`${c.product?.label ?? c.f["application.product"]} is outside Anika's mandate: ${D.policy.mandate.note}`); }
  else if (knock.length) { outcome = "DECLINE"; daRule = "R2 hard knock-out"; reasons.push(...knock); }
  else if (s.packError) { outcome = "REFER"; daRule = "R3 lender match unavailable"; reasons.push("Lender catalogue could not be evaluated: " + s.packError); }
  else if (!live.length) { outcome = "DECLINE"; daRule = "R3 no lender accepts"; reasons.push(`All ${s.rows.length} lender products on the panel decline under their policy`); }
  else if (!candidates.length) {
    const b = bestServicing(s.rows);
    const gaps = servicingGaps(c);
    if (gaps.length) {
      outcome = "REFER"; daRule = "R4 servicing not confirmed";
      reasons.push(`Serviceability cannot be confirmed with the information held: missing ${gaps.join(", ")}`);
    } else {
      outcome = "DECLINE"; daRule = "R4 does not service";
      reasons.push(`Does not service with any of ${live.length} lenders still in policy` + (b?.nsr !== null && b?.nsr !== undefined ? ` (best NSR ${b.nsr}, surplus ${money(b.umi)}/month)` : ""));
    }
  }
  else if ((c.amount ?? 0) > da) { outcome = "REFER"; daRule = "R5 above delegated authority"; reasons.push(`Loan ${money(c.amount)} is above Anika's ${money(da)} delegated authority`); }
  else if (D.policy.refer_grades.includes(s.risk.grade)) { outcome = "REFER"; daRule = "R6 risk grade"; reasons.push(`Risk grade ${s.risk.grade} (PD ${pct(s.risk.pd)}) needs a credit manager`); }
  else if (c.applicantType === "consumer" && s.risk.grade === "C" && c.amount > D.policy.consumer_grade_c_max_amount) {
    outcome = "REFER"; daRule = "R7 grade C amount"; reasons.push(`Consumer grade C above ${money(D.policy.consumer_grade_c_max_amount)}`);
  }
  else if (frameworkRefer.length) { outcome = "REFER"; daRule = "R8 risk framework"; reasons.push(...frameworkRefer.map((x) => `${x.id} ${x.name}: ${x.detail}`)); }
  else if (s.fileNote.red_flags.length) { outcome = "REFER"; daRule = "R9 red flag"; reasons.push(...s.fileNote.red_flags); }
  else if (!["approve_in_principle", "conditional"].includes(s.chosen.pack.status) || s.chosen.pack.blockingFacts.length) {
    outcome = "REFER"; daRule = "R10 lender needs information";
    reasons.push(`${s.chosen.lender}: ${s.chosen.pack.why}`);
    const q = (r?.nextQuestions ?? [])[0];
    if (q) reasons.push(`Ask next: ${q.question}`);
  }
  else { outcome = "APPROVE"; daRule = "R12 within authority"; reasons.push(`Grade ${s.risk.grade}, services with ${s.chosen.lender}, within ${money(da)} authority`); }

  const hardStop = outcome === "DECLINE" || daRule.startsWith("R1 ");
  if (outcome === "DECLINE") { s.alternatives = []; }
  let conf = confidence(D, c, s, outcome, hardStop);
  if (outcome === "APPROVE" && conf.score < D.framework.stoik.min_confidence_to_auto_decide) {
    outcome = "REFER"; daRule = "R11 low confidence";
    reasons.unshift(`Confidence ${conf.score} is below ${D.framework.stoik.min_confidence_to_auto_decide}: ${conf.drivers.join("; ")}`);
    conf = confidence(D, c, s, outcome, hardStop);
  }

  const decision = {
    id: c.id, label: c.label, asOf, anikaVersion: ANIKA_VERSION, packAgent: AGENT_VERSION,
    product: { id: c.f["application.product"], label: c.product?.label, category: c.category, security: c.security, applicantType: c.applicantType, redirectedFrom: c.redirectedFrom ?? null },
    amount: c.amount, term: c.term, outcome, outcomeLabel: OUTCOME_LABEL[outcome], daRule, reasons, confidence: conf,
    risk: s.risk, marketRisk: s.marketRisk, buffers: s.buffers, living,
    recommended: s.chosen && outcome !== "DECLINE" ? slim(s.chosen) : null, alternatives: s.alternatives.map(slim), statementsTradeOff: s.statementsTradeOff,
    lenders: s.rows.map(slim).sort((a, b) => (a.anikaRank ?? 99) - (b.anikaRank ?? 99) || STATUS_GROUP[a.packStatus] - STATUS_GROUP[b.packStatus]),
    conditions: s.fileNote.conditions, nextQuestions: (r?.nextQuestions ?? []).slice(0, 4).map((q) => ({ fact: q.fact, question: q.question, unlocks: q.unlocks })),
    structureOptions: (r?.structureOptions ?? []).slice(0, 3).map((o) => ({ description: o.description, unlocks: (o.unlocks ?? []).map((u) => `${u.lender} ${u.from} to ${u.to}`) })),
    framework: s.framework, fileNote: s.fileNote, undisclosed: s.undisclosed, packSummary: r?.summary ?? null,
    audit: { catalogFingerprint: s.catalogFingerprint, scorecard: s.risk.version, pricingModel: s.marketRisk?.version, policy: D.policy.version,
      framework: D.framework.version, spendingModel: D.spending.version, hemTable: D.hem.table_release, inputs: { facts: app.facts, evidence: app.evidence ?? {} } },
  };
  decision.journey = [...customerSteps(D, c), ...anikaSteps(c, s, decision)];
  return decision;
}

function slim(x) {
  return {
    lenderId: x.lenderId, lender: x.lender, productId: x.productId, product: x.product, logo: x.logo, segment: x.segment, anikaRank: x.anikaRank ?? null,
    packStatus: x.pack.status, packWhy: x.pack.why, outlook: x.pack.outlook, outlookBand: x.pack.outlookBand, blockingFacts: x.pack.blockingFacts.map((b) => b.fact),
    rate: x.rate, rateMethod: x.rateMethod, comparisonRate: x.comparisonRate, repayment: x.repayment, totalCost: x.totalCost,
    policyVersion: x.policyVersion, policyStatus: x.policyStatus,
    servicing: x.servicing ? { status: x.servicing.status, basis: x.servicing.basis, nsr: x.servicing.nsr, umi: x.servicing.umi, dti: x.servicing.dti, dscr: x.servicing.dscr,
      assessmentRatePct: x.servicing.assessmentRatePct, newRepayment: x.servicing.newRepayment, livingUsed: x.servicing.livingUsed, livingBasis: x.servicing.livingBasis,
      livingOptions: x.servicing.livingOptions ?? null, housingUsed: x.servicing.housingUsed, netMonthlyIncome: x.servicing.netMonthlyIncome, existingCommitments: x.servicing.existingCommitments, checks: x.servicing.checks } : null,
    bankStatements: x.bankStatements ?? null,
  };
}
