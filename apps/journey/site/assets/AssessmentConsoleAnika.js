// Assessment console: Anika Live tab.
//
// Shows staff the same live lender metrics the customer sees on the Anika Live rail, from the Anika lender matching
// agent (anika-agent-1.0, see AnikaLiveAgent.js). It reruns as the customer types (useAnikaLive, 250 ms debounce)
// and runs in the browser, so it is live even while the Python engines are still working.
// Commission is never an input to the ranking and is never shown here either.

import { useAnikaLive } from "./AnikaRecommendations.js";
import { useAnikaDecision, customerDecision } from "./AnikaDecision.js";
import { lenderLogo } from "./LenderLogoRegistry.js";
import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";

const { jsx, jsxs, Fragment } = jsxRuntime();

const money = value => Number.isFinite(value) ? `$${Math.round(value).toLocaleString("en-AU")}` : "—";
const pct = value => Number.isFinite(value) ? `${value.toFixed(2)}%` : "—";
const DECISION = {
  approve_in_principle: ["ok", "Approve in principle"],
  conditional: ["ok", "Conditional"],
  needs_information: ["pend", "Needs information"],
  refer: ["warn", "Refer"],
  decline: ["bad", "Decline"],
};
const METHOD = {
  confirmed_offer: "Confirmed offer",
  lender_rate_grid: "Lender rate grid",
  risk_position_in_published_range: "Position in published range",
  headline_plus_peer_spread: "Advertised rate + peer spread",
  quote_required: "Quote required",
};
const OUTLOOK_CLASS = { strong: "ok", good: "ok", fair: "warn", weak: "bad" };

const ranked = review => {
  const rows = (review?.rows ?? []).filter(row => row.agent);
  const live = rows.filter(row => row.agent.status !== "decline")
    .sort((a, b) => (a.agent.rank ?? 999) - (b.agent.rank ?? 999) || (b.agent.rankScore ?? -1) - (a.agent.rankScore ?? -1));
  const declined = rows.filter(row => row.agent.status === "decline").sort((a, b) => a.lender.localeCompare(b.lender));
  return { live, declined };
};

/** Live review for the console. Call it on every render (it is a hook), before any early return. */
export function useConsoleAnikaLive(state) {
  const review = useAnikaLive(state ?? {});
  const decisionView = useAnikaDecision(state ?? {});   // both hooks run on every render
  return review ? { ...review, decisionView } : review;
}

// ── Anika's decision (staff view: the full decision, including what the customer never sees) ─────────────────────
const OUTCOME_KIND = { APPROVE: "ok", REFER: "warn", DECLINE: "bad" };
const CHECK_KIND = { pass: "ok", fail: "bad", unknown: "pend" };
const SVC_KIND = { pass: "ok", declaration: "pend", marginal: "warn", unknown: "pend", fail: "bad" };
const pctOf = (value, d = 1) => Number.isFinite(value) ? `${(value * 100).toFixed(d)}%` : "—";

function DecisionConsole({ view }) {
  const d = view?.decision;
  if (!d) return jsx("section", { className: "ac-card", children: jsx("p", { className: "ac-lede", children: view?.error
    ? "Anika's decision couldn't run for these answers."
    : view?.updating ? "Anika is working out a decision…" : "Anika's decision starts once the customer has chosen a product." }) });
  const shown = customerDecision(d);
  const risk = d.risk ?? {};
  const conf = d.confidence ?? {};
  const fn = d.fileNote ?? {};
  const live = (d.lenders ?? []).filter(l => l.servicing);
  return jsxs("section", { className: "ac-card ac-decision" + (view.updating ? " is-updating" : ""), children: [
    jsxs("h4", { className: "ac-h4", children: ["Anika's decision ", jsx("small", { children: `${d.anikaVersion} · ${d.daRule}` })] }),
    jsxs("div", { className: "ac-kpis", children: [
      jsxs("div", { children: [jsx("span", { children: "Outcome" }), jsx("strong", { children: jsx(Pill, { kind: OUTCOME_KIND[d.outcome] ?? "pend", children: d.outcomeLabel }) })] }),
      jsxs("div", { children: [jsx("span", { children: "Risk grade" }), jsx("strong", { children: `${risk.grade ?? "—"} · PD ${pctOf(risk.pd)}` })] }),
      jsxs("div", { children: [jsx("span", { children: "5Cs score" }), jsx("strong", { children: Number.isFinite(risk.score) ? `${Math.round(risk.score)}/1000` : "—" })] }),
      jsxs("div", { children: [jsx("span", { children: "Confidence" }), jsx("strong", { children: `${conf.score ?? "—"} · ${conf.band ?? "—"}` })] }),
    ] }),
    jsx("ul", { className: "ac-decision-reasons", children: (d.reasons ?? []).map((r, i) => jsx("li", { children: r }, i)) }),
    d.recommended ? jsx("p", { className: "ac-lede", children: `Recommended: ${d.recommended.lender} (${d.recommended.product}) at ${pct(d.recommended.rate)}, ${money(d.recommended.repayment)}/month`
      + (d.alternatives?.length ? `. Alternatives: ${d.alternatives.map(a => `${a.lender} ${pct(a.rate)}`).join(", ")}` : "") }) : null,
    d.statementsTradeOff ? jsx("p", { className: "ac-lede ac-al-note", children: d.statementsTradeOff }) : null,
    shown ? jsx("p", { className: "ac-lede ac-muted", children: `Customer sees: "${shown.title}"${shown.needs.length ? ` · still needed: ${shown.needs.join("; ")}` : ""}` }) : null,
    jsxs("div", { className: "ac-decision-grid", children: [
      jsxs("div", { children: [
        jsx("h5", { children: "Confidence" }),
        jsx("table", { className: "ac-table", children: jsx("tbody", { children: Object.entries(conf.parts ?? {}).map(([k, v]) =>
          jsxs("tr", { children: [jsx("td", { children: k }), jsx("td", { children: `${v} / ${conf.max?.[k] ?? "—"}` })] }, k)) }) }),
        jsx("p", { className: "ac-lede ac-muted", children: (conf.drivers ?? []).join(" · ") }),
      ] }),
      jsxs("div", { children: [
        jsx("h5", { children: "Risk and buffers" }),
        jsx("table", { className: "ac-table", children: jsx("tbody", { children: [
          ...Object.entries(risk.factors ?? {}).map(([k, v]) => jsxs("tr", { children: [jsx("td", { children: k }), jsx("td", { children: Number(v).toFixed(2) })] }, k)),
          d.marketRisk ? jsxs("tr", { children: [jsx("td", { children: "Market model" }), jsx("td", { children: `${d.marketRisk.grade} · PD ${pctOf(d.marketRisk.pd)}` })] }, "mr") : null,
          d.buffers ? jsxs("tr", { children: [jsx("td", { children: "Buffers" }), jsx("td", { children: `rate +${d.buffers.rate_buffer_pct}% · HEM +${d.buffers.hem_buffer_pct}% · income −${d.buffers.income_buffer_pct}%` })] }, "buf") : null,
          d.living?.hem ? jsxs("tr", { children: [jsx("td", { children: "HEM" }), jsx("td", { children: `${money(d.living.hem.indexed)}/month · ${d.living.hem.household ?? ""}` })] }, "hem") : null,
        ] }) }),
      ] }),
    ] }),
    live.length ? jsxs("div", { children: [
      jsx("h5", { children: "Affordability by lender" }),
      jsx("table", { className: "ac-table", children: jsx("tbody", { children: live.map(l => jsxs("tr", { children: [
        jsxs("td", { children: [jsx("strong", { children: l.lender }), jsx("small", { children: l.product })] }),
        jsx("td", { children: jsx(Pill, { kind: SVC_KIND[l.servicing.status] ?? "pend", children: l.servicing.status }) }),
        jsx("td", { children: l.servicing.basis === "business_cash_flow" ? `DSCR ${l.servicing.dscr ?? "—"}`
          : `NSR ${l.servicing.nsr ?? "—"} · surplus ${Number.isFinite(l.servicing.umi) ? money(l.servicing.umi) : "—"} at ${l.servicing.assessmentRatePct ?? "—"}%` }),
        jsx("td", { children: l.bankStatements ? `statements ${Math.round(l.bankStatements.likelihood * 100)}%` : "" }),
      ] }, `${l.lenderId}-${l.productId}`)) }) }),
    ] }) : null,
    jsxs("div", { children: [
      jsx("h5", { children: "Risk framework" }),
      jsx("table", { className: "ac-table", children: jsx("tbody", { children: (d.framework ?? []).map(x => jsxs("tr", { children: [
        jsx("td", { children: `${x.id} ${x.name}` }), jsx("td", { children: jsx(Pill, { kind: CHECK_KIND[x.status] ?? "pend", children: `${x.status}${x.status === "fail" ? ` · ${x.effect}` : ""}` }) }),
        jsx("td", { children: x.detail }),
      ] }, x.id)) }) }),
    ] }),
    jsxs("div", { children: [
      jsx("h5", { children: "File note" }),
      jsx("p", { className: "ac-lede", children: fn.summary }),
      ...[["Strengths", fn.strengths], ["Weaknesses", fn.weaknesses], ["Conditions", fn.conditions], ["Red flags", fn.red_flags]]
        .filter(([, items]) => items?.length).map(([label, items]) => jsxs("div", { className: "ac-decision-list", children: [
          jsx("span", { children: label }), jsx("ul", { children: items.map((item, i) => jsx("li", { children: item }, i)) })] }, label)),
    ] }),
    jsx("p", { className: "ac-al-meta", children: `Pre-assessment, not a credit decision · policy ${d.audit?.policy ?? "—"} · framework ${d.audit?.framework ?? "—"} · scorecard ${d.audit?.scorecard ?? "—"} (expert placeholder weights) · catalog ${String(d.audit?.catalogFingerprint ?? "").slice(0, 10)} · as of ${d.asOf}` }),
  ] });
}

/** The header tile text: Anika's top pick, or why there isn't one yet. */
const needsAssetClass = state => ["equipment", "bizvehicle"].includes(state?.loanType) && !["primary", "secondary", "tertiary"].includes(state?.equipmentClass);

export function anikaLiveTop(review, state) {
  if (!review) return "Checking…";
  if (review.error) return "Unavailable";
  const top = ranked(review).live[0];
  if (!top) return review.rows?.length ? "No lender inside criteria" : needsAssetClass(state) ? "Needs the asset class" : state?.loanType ? "Product not in catalog" : "Waiting for product";
  return `${top.lender} · ${pct(top.agent.rate)}`;
}

function Pill({ kind, children }) {
  return jsx("span", { className: `ac-pill ac-pill-${kind}`, children });
}

function Metric({ label, children, sub }) {
  return jsxs("div", { children: [jsx("span", { children: label }), jsx("strong", { children }), sub ? jsx("small", { children: sub }) : null] });
}

function Row({ row, both }) {
  const a = row.agent;
  const [kind, label] = DECISION[a.status] ?? ["pend", a.status ?? "—"];
  const logo = lenderLogo({ lenderId: row.lenderId, lender: row.lender });
  return jsxs("li", { className: `ac-al-row${a.pick ? " ac-al-pick" : ""}`, children: [
    jsxs("div", { className: "ac-al-head", children: [
      jsx("span", { className: "ac-al-rank", children: a.rank ?? "—" }),
      logo ? jsx("img", { src: logo.url, alt: "", className: "ac-al-logo", loading: "lazy" }) : null,
      jsxs("div", { className: "ac-al-name", children: [
        jsx("strong", { children: row.lender }),
        jsxs("small", { children: [row.product, both.has(row.lenderId) ? " · on the customer's rail" : " · agent catalog only"] }),
      ] }),
      jsxs("div", { className: "ac-al-pills", children: [a.pick ? jsx(Pill, { kind: "ok", children: "Top pick" }) : null, jsx(Pill, { kind, children: label })] }),
    ] }),
    jsxs("div", { className: "ac-al-metrics", children: [
      jsx(Metric, { label: "Outlook", sub: a.approvalProbability != null ? `${Math.round(a.approvalProbability * 100)}% calibrated` : null,
        children: a.outlook ? `${a.outlook.score} · ${a.outlook.label ?? ""}` : "—" }),
      jsx(Metric, { label: "Est. rate", sub: a.interval?.length === 2 ? `${a.interval[0].toFixed(2)}–${a.interval[1].toFixed(2)}%` : null, children: pct(a.rate) }),
      jsx(Metric, { label: "Incl. fees", children: pct(a.comparisonRate) }),
      jsx(Metric, { label: "Monthly", sub: a.totalCost != null ? `${money(a.totalCost)} total` : null, children: money(a.monthlyRepayment) }),
    ] }),
    jsxs("p", { className: "ac-al-basis", children: [METHOD[a.method] ?? a.method, a.questions?.length ? ` · To firm up: ${a.questions.join(" · ")}` : ""] }),
  ] });
}

/** The Anika Live tab. `results` are the Python engine's lender results, `leader` its shortlist leader. */
export function AnikaLiveConsole({ review, results = [], leader = null }) {
  if (!review) return jsx("p", { className: "ac-lede", children: "Anika is checking the lenders…" });
  if (review.error) return jsx("p", { className: "ac-lede ac-err", children: "The Anika agent couldn't run for these answers. The customer sees the previous lender metrics." });
  if (!review.rows?.length) return jsx("p", { className: "ac-lede", children: "Anika Live starts once the customer has chosen a product the lender catalog covers (for a business vehicle or equipment, once the asset class is chosen)." });
  const { live, declined } = ranked(review);
  const both = new Set(results.map(result => lenderLogo(result.lender ?? result)?.id).filter(Boolean));
  const top = live[0];
  const leaderName = leader?.lender?.displayName ?? null;
  const leaderId = leader ? lenderLogo(leader.lender ?? leader)?.id ?? null : null;
  const counts = review.counts ?? {};
  const meta = review.meta ?? {};
  return jsxs("div", { className: "ac-stack", children: [
    jsx(DecisionConsole, { view: review.decisionView }),
    jsxs("section", { className: "ac-card", children: [
      jsxs("div", { className: "ac-kpis", children: [
        jsxs("div", { children: [jsx("span", { children: "Top pick" }), jsx("strong", { children: top ? top.lender : "—" })] }),
        jsxs("div", { children: [jsx("span", { children: "Estimated rate" }), jsx("strong", { children: top ? pct(top.agent.rate) : "—" })] }),
        jsxs("div", { children: [jsx("span", { children: "Approval outlook" }), jsx("strong", { children: top?.agent.outlook ? `${top.agent.outlook.score} · ${top.agent.outlook.label}` : "—" })] }),
        jsxs("div", { children: [jsx("span", { children: "Products" }), jsx("strong", { children: `${live.length} in · ${declined.length} out` })] }),
      ] }),
      review.summary ? jsx("p", { className: "ac-lede", children: review.summary }) : null,
      leaderName && top && (leaderId ? leaderId !== top.lenderId : leaderName !== top.lender) ? jsx("p", { className: "ac-lede ac-al-note", children:
        `The Python engines' shortlist leader is ${leaderName}. Anika ranks on cost including fees, approval outlook and pricing certainty across the full catalog, so the two can differ. The customer's rail shows lenders both engines list, in Anika's order.` }) : null,
      jsx("p", { className: "ac-al-meta", children:
        `Live · ${meta.agentVersion ?? "anika-agent"} · catalog ${String(meta.catalogFingerprint ?? "").slice(0, 10) || "—"} · as of ${meta.asOf ?? "—"}${Number.isFinite(meta.ms) ? ` · ${Math.round(meta.ms)} ms` : ""} · updates as the customer types · commission is never a ranking input` }),
      Object.keys(counts).length ? jsx("div", { className: "ac-chips", children: Object.entries(counts).filter(([, n]) => n).map(([status, n]) =>
        jsx(Pill, { kind: (DECISION[status] ?? ["pend"])[0], children: `${(DECISION[status] ?? [, status])[1]} ${n}` }, status)) }) : null,
    ] }),
    jsxs("section", { className: "ac-card", children: [
      jsxs("h4", { className: "ac-h4", children: ["Ranked lenders ", jsx("small", { children: "estimated rate · rate incl. fees · repayment" })] }),
      jsx("ol", { className: "ac-al-list", children: live.map(row => jsx(Row, { row, both }, row.id)) }),
      jsx("p", { className: "ac-lede ac-muted", children: "Approval outlook is a 0–100 index, not a probability. A calibrated approval percentage appears once 30+ recorded outcomes calibrate the agent." }),
    ] }),
    declined.length ? jsxs("section", { className: "ac-card", children: [
      jsxs("h4", { className: "ac-h4", children: ["Outside current criteria ", jsx("small", { children: `${declined.length} products` })] }),
      jsx("table", { className: "ac-table", children: jsx("tbody", { children: declined.map(row => jsxs("tr", { children: [
        jsxs("td", { children: [jsx("strong", { children: row.lender }), jsx("small", { children: row.product })] }),
        jsx("td", { children: Array.isArray(row.agent.why) ? row.agent.why.map(w => w?.message ?? w?.text ?? String(w)).join(" · ") : (row.agent.why?.message ?? row.agent.why ?? "—") }),
      ] }, row.id)) }) }),
    ] }) : null,
  ] });
}
