import jsonLogic from "../anika-recommendation/logic.mjs";

export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const round = (x, d = 2) => (x === null || x === undefined || Number.isNaN(x) ? x : Math.round(x * 10 ** d) / 10 ** d);
export const has = (v) => v !== null && v !== undefined && v !== "";
export const money = (x) => "$" + Math.round(x).toLocaleString("en-AU");
export const pct = (x, d = 1) => (100 * x).toFixed(d) + "%";

/** Flat pack facts ("a.b": v) to a nested object so JSON Logic {"var": "a.b"} resolves. */
export function nest(flat) {
  const out = {};
  for (const [k, v] of Object.entries(flat)) {
    const parts = k.split(".");
    let o = out;
    for (let i = 0; i < parts.length - 1; i++) {
      if (typeof o[parts[i]] !== "object" || o[parts[i]] === null) o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = v;
  }
  return out;
}

/** Every {"var": ...} name used in a JSON Logic rule. */
export function varsOf(rule, acc = new Set()) {
  if (Array.isArray(rule)) rule.forEach((r) => varsOf(r, acc));
  else if (rule && typeof rule === "object") {
    for (const [op, arg] of Object.entries(rule)) {
      if (op === "var") acc.add(Array.isArray(arg) ? arg[0] : arg);
      else varsOf(arg, acc);
    }
  }
  return acc;
}

/** Evaluate a JSON Logic rule on flat facts. Returns true, false or null when a variable it needs is unknown. */
export function evalWhen(rule, flat) {
  if (!rule) return true;
  const missing = [...varsOf(rule)].filter((v) => !has(flat[v]));
  if (missing.length) return null;
  try { return !!jsonLogic.apply(rule, nest(flat)); } catch { return null; }
}

/** Monthly repayment on a reducing balance with an optional balloon. */
export function repayment(principal, annualRatePct, months, balloon = 0) {
  const r = annualRatePct / 100 / 12;
  if (!months) return 0;
  if (r === 0) return (principal - balloon) / months;
  const pvBalloon = balloon / (1 + r) ** months;
  return ((principal - pvBalloon) * r) / (1 - (1 + r) ** -months);
}
