// Living expenses: Anika's HEM agent and the essential / discretionary groups.
//
// The HEM agent predicts the Household Expenditure Measure (HEM) benchmark for the customer's household and splits it
// into a guide amount per category. It is a guide only: the customer enters and edits every amount, and nothing is
// filled in unless they choose to use the guide.
//
// The prediction mirrors the assessment engine exactly (services/api/app/engine/benchmarks.py, hem_monthly):
//   HEM a month = (base for single or couple + per dependant × dependants, max 6) × loading for the income band
// and serviceability uses max(declared living expenses, HEM × the lender's loading). When the engine has already
// returned its HEM figure (assessment.serviceability.hem), that figure is used, so the guide always matches what the
// lenders are assessed on. The table is illustrative, like the engine's: swap in the licensed HEM table in both places.
//
// The category split is Lumio's own guide (not part of the licensed HEM table): weights in GUIDE_WEIGHTS below.

import { mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";

const { useState, useMemo } = interop(reactModule(), 1);
const { jsx, jsxs, Fragment } = jsxRuntime();

/* ── HEM model (keep in step with benchmarks.py) ────────────────────────────────────────────────────────────── */
export const HEM_TABLE_VERSION = "illustrative FY2026-27";
const HEM_BASE = { single: 2150, couple: 3150 };
const HEM_PER_DEPENDANT = 560;
const HEM_INCOME_BANDS = [
  { upTo: 60000, loading: 1.0, label: "up to $60,000" },
  { upTo: 100000, loading: 1.08, label: "$60,001 to $100,000" },
  { upTo: 150000, loading: 1.16, label: "$100,001 to $150,000" },
  { upTo: 250000, loading: 1.26, label: "$150,001 to $250,000" },
  { upTo: Infinity, loading: 1.38, label: "over $250,000" },
];
const PERIODS = { weekly: 52, fortnightly: 26, monthly: 12, annually: 1, quarterly: 4 };

/* ── Categories: ids are unchanged, so the engines, final summary and dashboard keep working ────────────────── */
export const EXPENSE_GROUPS = [
  {
    id: "essential",
    title: "Essential expenses",
    sub: "Everyday costs that are hard to cut back",
    icon: "Home",
    items: [
      { id: "groceries", icon: "ShoppingCart", name: "Groceries and food", sub: "Supermarket, fresh produce, school lunches", step: 50 },
      { id: "utilities", icon: "Zap", name: "Utilities and phone", sub: "Electricity, gas, water, internet, mobile", step: 20 },
      { id: "transport", icon: "Car", name: "Transport", sub: "Fuel, registration, tolls, parking, public transport", step: 20 },
      { id: "health", icon: "Heart", name: "Health and insurance", sub: "GP, prescriptions, health, car and home insurance", step: 20 },
      { id: "education", icon: "GraduationCap", name: "Education and childcare", sub: "School fees, daycare, uniforms, tutoring", step: 50 },
    ],
  },
  {
    id: "discretionary",
    title: "Discretionary spending",
    sub: "Lifestyle spending you can choose to change",
    icon: "Sparkles",
    items: [
      { id: "entertainment", icon: "Film", name: "Entertainment and dining", sub: "Restaurants, takeaway, streaming, events, holidays", step: 20 },
      { id: "clothing", icon: "Shirt", name: "Clothing and personal care", sub: "Clothing, haircuts, gym, grooming", step: 20 },
      { id: "other", icon: "Lightbulb", name: "Other", sub: "Pets, gifts, hobbies and anything else", step: 20 },
    ],
  },
];
export const EXPENSE_ITEMS = EXPENSE_GROUPS.flatMap(group => group.items.map(item => ({ ...item, group: group.id })));

// Share of the HEM amount (after education) for each category. Sums to 1.
const GUIDE_WEIGHTS = { groceries: 0.33, utilities: 0.15, transport: 0.16, health: 0.11, entertainment: 0.12, clothing: 0.08, other: 0.05 };
// Part of the per dependant HEM amount that goes on school and childcare; the rest is in groceries, clothing and so on.
const EDUCATION_SHARE_OF_DEPENDANT = 0.55;

const amountOf = value => {
  const parsed = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};
const round10 = value => Math.round(value / 10) * 10;
export const money = value => `$${Math.round(value || 0).toLocaleString("en-AU")}`;

/** The customer's declared gross income a year, the way the engine's applicant profile adds it up. */
export function declaredAnnualIncome(state) {
  return (state.incomeTypes ?? []).reduce((total, type) => {
    const entry = state.incomeEntries?.[type] ?? {};
    const per = PERIODS[String(entry.frequency ?? "annually").toLowerCase()] ?? 1;
    return total + amountOf(entry.amount) * per;
  }, 0);
}

/** The HEM agent's prediction for this household: total, inputs and a guide amount for every category. */
export function hemPrediction(state, assessment) {
  const isCouple = ["married", "defacto"].includes(state.relationshipStatus);
  const dependants = Math.min(6, Math.max(0, Math.floor(amountOf(state.dependants))));
  const income = declaredAnnualIncome(state);
  const band = HEM_INCOME_BANDS.find(item => income <= item.upTo) ?? HEM_INCOME_BANDS[0];
  const modelled = Math.round((HEM_BASE[isCouple ? "couple" : "single"] + HEM_PER_DEPENDANT * dependants) * band.loading);
  const engine = Number(assessment?.serviceability?.hem);
  const total = Number.isFinite(engine) && engine > 0 ? Math.round(engine) : modelled;
  const scale = modelled > 0 ? total / modelled : 1;

  const education = dependants ? round10(dependants * HEM_PER_DEPENDANT * band.loading * EDUCATION_SHARE_OF_DEPENDANT * scale) : 0;
  const rest = Math.max(0, total - education);
  const guide = { education };
  for (const [id, weight] of Object.entries(GUIDE_WEIGHTS)) guide[id] = round10(rest * weight);
  // Rounding: put the difference in groceries so the guide adds up to the benchmark.
  guide.groceries += total - Object.values(guide).reduce((sum, value) => sum + value, 0);

  const groupGuide = Object.fromEntries(EXPENSE_GROUPS.map(group => [group.id, group.items.reduce((sum, item) => sum + guide[item.id], 0)]));
  return {
    total, guide, groupGuide, isCouple, dependants, income, band,
    source: Number.isFinite(engine) && engine > 0 ? "engine" : "model",
    household: `${isCouple ? "a couple" : "a single person"}${dependants ? ` with ${dependants} ${dependants === 1 ? "dependant" : "dependants"}` : " with no dependants"}`,
  };
}

/** How the customer's figure compares with the prediction. */
function comparison(declared, total) {
  if (!declared) return { tone: "info", label: "Waiting for your amounts", text: "Enter what you spend, or start from my guide and change any amount." };
  const ratio = declared / total;
  if (ratio < 0.9) return { tone: "warn", label: "Below the benchmark", text: `You've entered ${money(declared)} a month, ${money(total - declared)} under the benchmark. Lenders use whichever is higher, so they'll use ${money(total)}. If you've left something out, add it now.` };
  if (ratio <= 1.1) return { tone: "ok", label: "In line with households like yours", text: `You've entered ${money(declared)} a month, ${Math.round(declared) === Math.round(total) ? "the same as" : "close to"} the benchmark of ${money(total)}. Lenders will use ${Math.round(declared) < Math.round(total) ? "the benchmark, which is only a little higher" : "your figure"}.` };
  return { tone: "info", label: "Above the benchmark", text: `You've entered ${money(declared)} a month, ${money(declared - total)} over the benchmark. Lenders will use your figure. That's fine if it's what you spend. Leave out costs that won't continue.` };
}

const Chevron = ({ className }) => jsx("svg", { className, width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false", children: jsx("path", { d: "m6 9 6 6 6-6" }) });

/* ── HEM agent card ─────────────────────────────────────────────────────────────────────────────────────────── */
export function HemAgentCard({ prediction, declared, shared, unsetCount, onUseGuide, Avatar, Icon }) {
  const [open, setOpen] = useState(false);
  const status = comparison(declared, prediction.total);
  const pct = Math.min(100, Math.round((declared / Math.max(declared, prediction.total, 1)) * 100));
  const markPct = Math.min(100, Math.round((prediction.total / Math.max(declared, prediction.total, 1)) * 100));
  return jsxs("section", { className: "hem-agent", "aria-labelledby": "hem-agent-title", children: [
    jsxs("div", { className: "hem-head", children: [
      Avatar ? jsx(Avatar, { size: 40 }) : null,
      jsxs("div", { className: "hem-head-text", children: [
        jsxs("div", { className: "hem-eyebrow", children: ["Anika · HEM agent ", jsx("span", { className: "hem-badge", children: "Guide only" })] }),
        jsx("h3", { id: "hem-agent-title", className: "hem-title", children: "What households like yours usually spend" }),
        jsxs("p", { className: "hem-sub", children: [
          "Lenders check your living expenses against the Household Expenditure Measure (HEM). For ",
          prediction.household, prediction.income ? ` earning about ${money(prediction.income)} a year before tax` : "",
          ", I predict a benchmark of:",
        ] }),
      ] }),
    ] }),
    jsxs("div", { className: "hem-figures", children: [
      jsxs("div", { className: "hem-total", children: [
        jsx("span", { className: "hem-label", children: "Predicted benchmark" }),
        jsxs("strong", { children: [money(prediction.total), jsx("small", { children: " a month" })] }),
        jsx("span", { className: "hem-note", children: "Excludes rent and loan repayments" }),
      ] }),
      jsxs("div", { className: "hem-split", children: [
        jsxs("div", { children: [jsx("span", { className: "hem-label", children: "Essentials" }), jsx("strong", { children: money(prediction.groupGuide.essential) }), jsx("span", { className: "hem-note", children: prediction.dependants ? "Food, bills, transport, health, school" : "Food, bills, transport, health" })] }),
        jsxs("div", { children: [jsx("span", { className: "hem-label", children: "Discretionary" }), jsx("strong", { children: money(prediction.groupGuide.discretionary) }), jsx("span", { className: "hem-note", children: "Dining, clothing, other" })] }),
      ] }),
    ] }),
    jsxs("div", { className: `hem-compare hem-${status.tone}`, role: "status", children: [
      jsxs("div", { className: "hem-compare-head", children: [
        jsx("span", { className: "hem-compare-label", children: status.label }),
        jsx("span", { className: "hem-compare-figure", children: declared ? `${shared ? "Your share " : "You "}${money(declared)} · benchmark ${money(prediction.total)}` : `Benchmark ${money(prediction.total)}` }),
      ] }),
      jsxs("div", { className: "hem-meter", "aria-hidden": "true", children: [
        jsx("span", { className: "hem-meter-fill", style: { width: `${pct}%` } }),
        jsx("span", { className: "hem-meter-mark", style: { left: `${markPct}%` } }),
      ] }),
      jsx("p", { children: status.text }),
    ] }),
    jsxs("div", { className: "hem-actions", children: [
      unsetCount > 0 ? jsxs("button", { type: "button", className: "hem-use", onClick: onUseGuide, children: [
        Icon ? jsx(Icon, { name: "Sparkles", size: 15 }) : null,
        unsetCount === EXPENSE_ITEMS.length ? "Start from my guide" : `Use my guide for the ${unsetCount} left`,
      ] }) : null,
      jsx("p", { className: "hem-control", children: "You're in control. Change any amount below to what you actually spend. My guide only fills categories you haven't entered." }),
    ] }),
    jsxs("button", { type: "button", className: "hem-how", "aria-expanded": open, "aria-controls": "hem-how-body", onClick: () => setOpen(!open), children: [
      "How I worked this out", jsx(Chevron, { className: open ? "hem-rot" : undefined }),
    ] }),
    open ? jsxs("div", { id: "hem-how-body", className: "hem-how-body", children: [
      jsxs("ul", { children: [
        jsx("li", { children: `Household: ${prediction.household}.` }),
        jsx("li", { children: `Income band: ${prediction.income ? prediction.band.label : "not entered yet, so I've used the lowest band"} a year.` }),
        jsx("li", { children: "Rent, board and loan repayments aren't part of HEM. Lenders count them separately." }),
        jsx("li", { children: "Lenders use your figure or the benchmark, whichever is higher. A higher figure can lower how much you can borrow." }),
        shared ? jsx("li", { children: "You share costs with your partner, so lenders compare your share with the benchmark for your whole household." }) : null,
      ] }),
      jsx("p", { children: `The split into categories is a guide based on typical spending, not part of HEM. Table: ${HEM_TABLE_VERSION}${prediction.source === "engine" ? ", matched to your assessment" : ""}.` }),
    ] }) : null,
  ] });
}

/* ── Essential and discretionary groups ────────────────────────────────────────────────────────────────────── */
function GroupHeader({ group, open, onToggle, total, guide, entered, count, Icon }) {
  const done = entered === count;
  return jsxs("button", { type: "button", className: "eg-head", "aria-expanded": open, "aria-controls": `eg-${group.id}`, onClick: onToggle, children: [
    jsx("span", { className: `eg-icon eg-icon-${group.id}`, children: Icon ? jsx(Icon, { name: group.icon, size: 18 }) : null }),
    jsxs("span", { className: "eg-text", children: [jsx("span", { className: "eg-title", children: group.title }), jsx("span", { className: "eg-sub", children: group.sub })] }),
    jsxs("span", { className: "eg-figs", children: [
      jsxs("span", { className: "eg-total", children: [money(total), jsx("small", { children: " a month" })] }),
      jsxs("span", { className: "eg-meta", children: [
        jsx("span", { className: `eg-count ${done ? "eg-done" : ""}`, children: done ? `All ${count} entered` : `${entered} of ${count} entered` }),
        jsx("span", { className: "eg-guide", children: `Guide ${money(guide)}` }),
      ] }),
    ] }),
    jsx("span", { className: `eg-chev ${open ? "eg-open" : ""}`, "aria-hidden": "true", children: jsx(Chevron, {}) }),
  ] });
}

function ExpenseRow({ item, value, guide, shareText, onSet, onStep, Stepper, Icon }) {
  const unset = value === undefined;
  const low = !unset && guide > 0 && value < guide * 0.5;
  return jsxs("div", { className: `expense-row${unset ? " er-unset" : ""}`, children: [
    jsxs("div", { className: "er-left", children: [
      jsx("div", { className: "er-icon", children: Icon ? jsx(Icon, { name: item.icon, size: 20 }) : null }),
      jsxs("div", { children: [
        jsx("div", { className: "er-name", children: item.name }),
        jsx("div", { className: "er-sub", children: item.sub }),
        jsxs("div", { className: "er-guide-row", children: [
          guide > 0 || unset
            ? jsx("button", { type: "button", className: `er-guide${unset ? " er-guide-unset" : ""}`, onClick: () => onSet(guide),
                "aria-label": `Use Anika's guide of ${money(guide)} a month for ${item.name}`, disabled: !unset && value === guide,
                children: unset ? `Use guide ${money(guide)}` : value === guide ? `Guide ${money(guide)} · in use` : `Guide ${money(guide)}` })
            : jsx("span", { className: "er-guide er-guide-none", children: "Guide $0 for your household" }),
          low ? jsx("span", { className: "er-low", children: "Lower than most households" }) : null,
        ] }),
      ] }),
    ] }),
    jsxs("div", { className: "er-right", children: [
      shareText ? jsx("div", { className: "er-share", children: shareText }) : null,
      jsx(Stepper, { label: item.name, value: value || 0, onDecrement: () => onStep(-item.step), onIncrement: () => onStep(item.step), onChange: onSet }),
    ] }),
  ] }, item.id);
}

export function ExpenseGroups({ expenses, prediction, sharedPct, showShare, onSet, onStep, Stepper, Icon }) {
  const firstOpen = useMemo(() => {
    const unset = group => group.items.some(item => expenses[item.id] === undefined);
    const essentialUnset = unset(EXPENSE_GROUPS[0]);
    return { essential: essentialUnset, discretionary: !essentialUnset && unset(EXPENSE_GROUPS[1]) };
  }, []);
  const [open, setOpen] = useState(firstOpen);
  const allOpen = EXPENSE_GROUPS.every(group => open[group.id]);
  const toggleAll = () => setOpen(Object.fromEntries(EXPENSE_GROUPS.map(group => [group.id, !allOpen])));

  const groups = EXPENSE_GROUPS.map(group => {
    const total = group.items.reduce((sum, item) => sum + (expenses[item.id] || 0), 0);
    const entered = group.items.filter(item => expenses[item.id] !== undefined).length;
    return { group, total, entered };
  });
  const total = groups.reduce((sum, item) => sum + item.total, 0);

  return jsxs(Fragment, { children: [
    jsxs("div", { className: "eg-toolbar", children: [
      jsx("p", { children: "Enter what you usually spend in a month. Open a group to change its amounts." }),
      jsx("button", { type: "button", className: "eg-toggle-all", onClick: toggleAll, children: allOpen ? "Collapse all" : "Expand all" }),
    ] }),
    groups.map(({ group, total: groupTotal, entered }) => jsxs("div", { className: `eg ${open[group.id] ? "eg-is-open" : ""}`, "data-group": group.id, children: [
      jsx(GroupHeader, { group, open: !!open[group.id], onToggle: () => setOpen({ ...open, [group.id]: !open[group.id] }),
        total: groupTotal, guide: prediction.groupGuide[group.id], entered, count: group.items.length, Icon }),
      open[group.id] ? jsx("div", { id: `eg-${group.id}`, className: "eg-body", role: "region", "aria-label": group.title,
        children: group.items.map(item => jsx(ExpenseRow, {
          item, value: expenses[item.id], guide: prediction.guide[item.id] ?? 0,
          shareText: showShare ? `Your share: ${money((expenses[item.id] || 0) * sharedPct / 100)}` : null,
          onSet: value => onSet(item.id, value), onStep: delta => onStep(item.id, delta), Stepper, Icon,
        }, item.id)) }) : null,
    ] }, group.id)),
    jsxs("div", { className: "total-bar eg-totalbar", children: [
      jsxs("div", { children: [
        jsx("div", { className: "tb-label", children: "Total monthly expenses" }),
        jsx("div", { className: "tb-sub", children: `Essentials ${money(groups[0].total)} · Discretionary ${money(groups[1].total)} · ${money(total * 12)} a year` }),
      ] }),
      jsx("div", { children: jsx("div", { className: "tb-val", children: money(total) }) }),
    ] }),
  ] });
}
