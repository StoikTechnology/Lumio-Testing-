// Anika's decision in Anika Live.
//
// The Anika decision super agent (anika-0.3, assets/anika-decision/, from the "Anika Decision Preview" artifact and the
// Stoik AI Lending Agents and Credit Decisioning Policy) runs on the same facts and lender catalog as Anika Live:
//   lender match (26 lenders) → affordability per lender's servicing policy, two passes for the buffers → 5Cs risk grade
//   and PD → bank statement outlook → APRA / ASIC aligned controls and the Stoik risk appetite → delegated authority
//   matrix (approve in principle within $100,000, refer, decline) with a confidence score and conditions.
//
// It reruns 500 ms after the customer's last answer, in a module worker (assets/anika-decision/worker.mjs) so typing
// never stutters; if workers aren't available it runs on the page instead.
//
// Two views of one decision:
//   customerDecision()   what the customer sees on the Anika Live rail: the outcome in plain words, affordability from
//                        their own figures, and what's still needed. Never the risk grade, PD, delegated authority rule,
//                        thresholds, framework checks or file note (the customer view rule in AGENTS.md).
//   the full decision    staff only, in the Assessment console's Anika Live tab (AssessmentConsoleAnika.js).
//
// It is a pre-assessment, not a credit decision: lenders make the decision, and an assessor confirms the chosen
// lender's policy before submission.

import { mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { recommendationFacts } from "./AnikaRecommendations.js";
import { customerLine } from "./AnikaLiveAgent.js";

const { useEffect, useRef, useState } = interop(reactModule(), 1);
const { jsx, jsxs } = jsxRuntime();

const money = value => `$${Math.round(Math.abs(value) || 0).toLocaleString("en-AU")}`;
const asOfToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** What the engine needs: the journey's facts (the same ones Anika Live prices on) and the evidence held so far. */
export function decisionInput(state, now = new Date()) {
  const facts = recommendationFacts(state, now);
  const evidence = { verified: false };
  if (Number.isFinite(Number(state.bureauScore)) && state.bureauScore !== null && state.bureauScore !== "") evidence.creditFile = { held: true };
  if (state.bankConnected) evidence.bankStatements = { held: true, dishonours_90d: state.bankConduct === "dishonours" ? 3 : 0 };
  if (state.uploadedDocs?.payslips) evidence.incomeDocuments = ["payslips"];
  return { id: "journey", label: "Customer journey", facts, evidence };
}

// ── running the engine ─────────────────────────────────────────────────────────────────────────────────────────────
let worker = null, workerFailed = false, seq = 0;
const pending = new Map();

function viaWorker(app, asOf) {
  if (!worker && !workerFailed) {
    try {
      worker = new Worker(new URL("./anika-decision/worker.mjs", import.meta.url), { type: "module", name: "anika-decision" });
      worker.onmessage = event => {
        const { id, decision, error } = event.data ?? {};
        const job = pending.get(id);
        if (!job) return;
        pending.delete(id);
        error ? job.reject(new Error(error)) : job.resolve(decision);
      };
      worker.onerror = event => {
        workerFailed = true; worker?.terminate(); worker = null;
        for (const job of pending.values()) job.reject(new Error(event?.message || "worker failed"));
        pending.clear();
      };
    } catch { workerFailed = true; worker = null; }
  }
  if (!worker) return null;
  const id = ++seq;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); worker.postMessage({ id, app, asOf }); });
}

async function onPage(app, asOf) {
  const { decide } = await import("./anika-decision/anika.mjs");
  return decide(app, { asOf });
}

/** Run one decision: in the worker, or on the page when workers aren't available. */
export async function runDecision(app, asOf = asOfToday()) {
  const viaW = viaWorker(app, asOf);
  if (viaW) {
    try { return await viaW; } catch { workerFailed = true; }
  }
  return onPage(app, asOf);
}

/** Anika's decision for the journey so far: { decision, updating, error }. Keeps the last decision while updating. */
export function useAnikaDecision(state) {
  const key = JSON.stringify(decisionInput(state ?? {}));
  const [view, setView] = useState({ decision: null, updating: false, error: false });
  const latest = useRef(key);
  useEffect(() => {
    latest.current = key;
    const app = JSON.parse(key);
    if (!app.facts["application.product"]) { setView({ decision: null, updating: false, error: false }); return; }
    setView(v => ({ ...v, updating: true }));
    const timer = setTimeout(() => {
      runDecision(app).then(decision => {
        if (latest.current === key) setView({ decision, updating: false, error: false });
      }).catch(error => {
        console.warn("[anika] decision unavailable:", error?.message ?? error);
        if (latest.current === key) setView(v => ({ ...v, updating: false, error: true }));
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [key]);
  return view;
}

// ── the customer's view ────────────────────────────────────────────────────────────────────────────────────────────
const GAP_WORDS = {
  income: "your income", "declared living expenses": "your living expenses", "rent or board": "your rent or board",
  "existing debts": "your debts (or that you have none)", "business net profit or financials": "your business's profit or financials",
};
const listWords = words => words.length <= 1 ? words[0] ?? "" : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

// File note conditions, in the customer's words. Anything without customer wording stays with the broker.
const CONDITIONS = [
  [/^Verify income/, "Two recent payslips (or your latest tax return if you're self employed)"],
  [/bank statements/i, "Your bank statements (connect your bank to share them securely)"],
  [/^Confirm declared living expenses/, "A quick check of your living expenses"],
  [/^Capture declared living expenses/, "Your living expenses"],
  [/^Asset inspection/, "An inspection and valuation of the vehicle"],
  [/proof of deposit/i, "Proof of your deposit"],
  [/^Provide (.+)/, m => `Your ${m[1].charAt(0).toLowerCase()}${m[1].slice(1)}`],
];
function customerConditions(conditions = []) {
  const out = [];
  for (const condition of conditions) {
    for (const [re, words] of CONDITIONS) {
      const m = condition.match(re);
      if (m) { const text = typeof words === "function" ? words(m) : words; if (!out.includes(text)) out.push(text); break; }
    }
  }
  return out;
}
// The rail's "what will confirm it" lines, as short "still needed" items. Affordability lines are left out: the
// decision has already tested affordability on what was entered.
const CHECKS = [
  [/credit check/i, "A credit check"],
  [/bank statements/i, "Your bank statements (connect your bank to share them securely)"],
  [/income, debts and expenses/i, null],
  [/rego or VIN/i, "Your vehicle's rego or VIN"],
  [/Australian Business Register/i, "An ABN check with the Australian Business Register"],
  [/accounting software/i, "Access to your accounting software"],
];
function customerChecks(questions = []) {
  const out = [];
  for (const q of questions) {
    const line = customerLine(q.fact);
    if (!line) continue;
    const hit = CHECKS.find(([re]) => re.test(line));
    const item = hit ? hit[1] : line.endsWith("?") ? line : null;
    if (item && !out.includes(item)) out.push(item);
  }
  return out;
}

/** The decision as the customer may see it. Returns null until there is a decision. */
export function customerDecision(decision) {
  if (!decision) return null;
  const rule = String(decision.daRule ?? "").split(" ")[0];
  const pick = decision.recommended;
  const svc = pick?.servicing;
  const base = { rule, confidence: decision.confidence?.band ?? null, lender: pick?.lender ?? null, rate: pick?.rate ?? null, needs: [], affordability: null };
  if (svc?.basis === "personal" && Number.isFinite(svc.umi)) {
    base.affordability = svc.status === "pass"
      ? { tone: "ok", text: `Repayments fit your budget, with about ${money(svc.umi)} a month to spare after lenders' safety buffers.` }
      : svc.status === "marginal" ? { tone: "warn", text: `Repayments fit, but only just: about ${money(svc.umi)} a month to spare after lenders' safety buffers.` } : null;
  } else if (svc?.basis === "business_cash_flow" && svc.status === "pass") {
    base.affordability = { tone: "ok", text: "Your business cash flow covers the repayments." };
  }

  if (decision.outcome === "APPROVE") {
    return { ...base, tone: "ok", title: "Looks likely to be approved in principle",
      text: pick ? `${pick.lender} looks like the best fit at an estimated ${pick.rate}% p.a.` : "", needs: customerConditions(decision.conditions) };
  }
  if (rule === "R4" && decision.daRule.includes("not confirmed")) {
    const gaps = (decision.reasons[0]?.split("missing ")[1] ?? "").split(", ").map(g => GAP_WORDS[g.trim()]).filter(Boolean);
    return { ...base, tone: "pend", title: "A few more details to go",
      text: `To check you can comfortably afford this loan, Anika needs ${gaps.length ? listWords(gaps) : "a few more details"}.` };
  }
  if (rule === "R10") {
    const checks = customerChecks(decision.nextQuestions);
    return { ...base, tone: "ok", title: "Looking good so far",
      text: pick ? `${pick.lender} looks like the best fit at an estimated ${pick.rate}% p.a. A couple of checks will firm this up.` : "A couple of checks will firm this up.",
      needs: [...new Set([...checks, ...customerConditions(decision.conditions)])].slice(0, 4) };
  }
  if (rule === "R4") {
    const shortfall = (decision.reasons[0]?.match(/surplus \$(-?[\d,]+)/)?.[1] ?? "").replace(/,/g, "");
    const short = Number(shortfall) < 0 ? ` Lenders would see you about ${money(Number(shortfall))} a month short after their safety buffers.` : "";
    return { ...base, tone: "bad", title: "The repayments don't fit your budget yet",
      text: `With the income, living costs and debts you've entered, this loan doesn't look affordable.${short} A smaller amount, a longer term or paying off a debt first could change that.`, affordability: null };
  }
  if (rule === "R2" || rule === "R3") {
    return { ...base, tone: "bad", title: "Outside our lenders' criteria for now",
      text: "Based on what you've told us, our lenders can't consider this loan as it stands. Changing the loan amount, term or type may help, or talk to us and we'll look at your options.",
      affordability: null, lender: null, rate: null };
  }
  // R1, R5 to R9, R11: a person looks at it. The reason is internal.
  return { ...base, tone: "warn", title: "A credit specialist will review this",
    text: rule === "R5" ? "Loans of this size are reviewed by one of our credit specialists once you apply. Nothing extra is needed from you yet."
      : "Anika has done the first check. One of our credit specialists will review your application before it goes to the lender.",
    needs: customerConditions(decision.conditions) };
}

/** The decision card at the top of the Anika Live rail. */
export function AnikaDecisionCard({ view }) {
  const shown = customerDecision(view?.decision);
  if (!shown) {
    if (view?.updating) return jsx("section", { className: "al-decision is-pend", "aria-busy": "true", children: jsx("p", { className: "al-decision-text", children: "Anika is working out a decision…" }) });
    return null;
  }
  return jsxs("section", { className: `al-decision is-${shown.tone}${view.updating ? " is-updating" : ""}`, "aria-labelledby": "al-decision-title", "aria-busy": view.updating ? "true" : "false", children: [
    jsxs("div", { className: "al-decision-head", children: [
      jsx("span", { className: "al-decision-label", children: "Anika's decision" }),
      shown.confidence && shown.confidence !== "Low" ? jsx("span", { className: "al-decision-conf", title: "How sure Anika is that a credit assessor with the same details would agree. It firms up as you add details.", children: `Confidence: ${shown.confidence}` }) : null,
    ] }),
    jsx("h3", { className: "al-decision-title", id: "al-decision-title", role: "status", "aria-live": "polite", children: shown.title }),
    shown.text ? jsx("p", { className: "al-decision-text", children: shown.text }) : null,
    shown.affordability ? jsx("p", { className: `al-decision-afford is-${shown.affordability.tone}`, children: shown.affordability.text }) : null,
    shown.needs.length ? jsxs("div", { className: "al-decision-needs", children: [
      jsx("span", { children: "Still needed" }),
      jsx("ul", { children: shown.needs.map(item => jsx("li", { children: item }, item)) }),
    ] }) : null,
    jsx("p", { className: "al-decision-fine", children: "Anika's pre-assessment, not a credit decision. The lender makes the final decision after assessing your application." }),
  ] });
}
