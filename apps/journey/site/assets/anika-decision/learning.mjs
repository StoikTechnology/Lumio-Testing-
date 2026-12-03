// Continuous learning loop for the decision service.
//
// Three feedback streams, each stored against the decision that produced it:
//   lender outcomes   approved / declined / conditions by the lender, with the quoted rate.
//                     Fed to the pack's calibrate(): per-lender approval curves on the outlook
//                     index (ready after 30 decided outcomes) and lender rate offsets.
//   loan performance  bad = 90+ days arrears, default, hardship or write-off within 12 months.
//                     Exported as training rows with Anika's 5Cs features (same names as the Python
//                     prototype) for champion / challenger PD training and validation there.
//   human feedback    broker and credit assessor agreement or override, with a reason.
//                     Override rates by DA rule point the credit committee at policy to review.
// Nothing here changes a live decision: a retrained model goes through validation gates and a named
// credit manager's sign-off before it is promoted (Python anika.learning.engine).
import { createOutcomeStore, calibrate } from "./pack.mjs";

export function createLedger() {
  const decisions = new Map(), lenderOutcomes = [], performance = [], feedback = [];
  return {
    recordDecision(d) {
      decisions.set(d.id, { id: d.id, asOf: d.asOf, outcome: d.outcome, daRule: d.daRule, grade: d.risk.grade, pd: d.risk.pd,
        features: d.risk.features, confidence: d.confidence.score, lenderId: d.recommended?.lenderId ?? null,
        productId: d.recommended?.productId ?? null, outlook: d.recommended?.outlook ?? null, rate: d.recommended?.rate ?? null,
        product: d.product.id, applicantType: d.product.applicantType, scorecard: d.risk.version });
    },
    recordLenderOutcome({ decisionId, outcome, quotedRate = null }) {
      const d = decisions.get(decisionId);
      if (!d?.lenderId) throw new Error(`No recommended lender on decision ${decisionId}`);
      lenderOutcomes.push({ decisionId, lenderId: d.lenderId, productId: d.productId, outcome, outlookScore: d.outlook, indicativeRate: d.rate, quotedRate });
    },
    recordPerformance({ decisionId, bad, monthsOnBook }) { performance.push({ decisionId, bad: !!bad, monthsOnBook }); },
    recordFeedback({ decisionId, role, agree, correctedOutcome = null, reason = "" }) {
      feedback.push({ decisionId, role, agree: !!agree, correctedOutcome, reason });
    },
    lenderCalibration() {
      const store = createOutcomeStore();
      for (const o of lenderOutcomes) store.record(o);
      return calibrate(store);
    },
    trainingRows() {
      return performance.filter((p) => p.monthsOnBook >= 12 || p.bad).map((p) => {
        const d = decisions.get(p.decisionId);
        return d && { id: d.id, bad: p.bad ? 1 : 0, applicant_type: d.applicantType, product: d.product, grade: d.grade, pd: d.pd, ...d.features };
      }).filter(Boolean);
    },
    feedbackSummary() {
      const byRule = {};
      for (const f of feedback) {
        const d = decisions.get(f.decisionId);
        const k = d?.daRule?.split(" ")[0] ?? "unknown";
        byRule[k] ??= { n: 0, overrides: 0, reasons: [] };
        byRule[k].n += 1;
        if (!f.agree) { byRule[k].overrides += 1; if (f.reason) byRule[k].reasons.push(f.reason); }
      }
      return Object.fromEntries(Object.entries(byRule).map(([k, v]) => [k, { ...v, overrideRate: v.n ? Math.round((100 * v.overrides) / v.n) / 100 : 0,
        review: v.n >= 10 && v.overrides / v.n > 0.2 }]));
    },
    toJSONL() {
      return [...[...decisions.values()].map((x) => ({ type: "decision", ...x })), ...lenderOutcomes.map((x) => ({ type: "lender_outcome", ...x })),
        ...performance.map((x) => ({ type: "performance", ...x })), ...feedback.map((x) => ({ type: "feedback", ...x }))].map((x) => JSON.stringify(x)).join("\n");
    },
  };
}
