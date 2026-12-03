// Lender-policy pricing (anika-pricing-2.1): the customer's risk and price measured against each lender's own policy.
//
// The general risk model (risk-pricing.mjs) says how risky the customer is in the market. Each lender then prices that
// risk its own way. This module reads the lender's policy and turns it into that lender's price:
//
//   1. Grade      the lender's own grade rules (set_tier) or best qualifying tier, from the engine
//   2. Grid       an exact rate cell (score band, asset class, living situation, tier) is the lender's own price
//   3. Headroom   how far the customer sits from each of the lender's decline and refer limits that they pass
//                 (minimum score, time in job, LVR, age, servicing ratio, ABN age...). Close to a limit = riskier to
//                 this lender:  E = 0.6 · max_i(w_i·e_i) + 0.4 · mean_i(w_i·e_i),  e_i = 1 − clip(headroom_i)
//   4. Lender risk  R_L = clip(R + 0.12 · (E − 0.15) · min(1, tested/4) + 0.04 · referrals)
//   5. Appetite   R_L against the window of the lender's market segment (or the tier's): within, edge or outside
//   6. Position   u = clip((R_L − L_s)/(U_s − L_s)) inside the tier's or product's range; internal scorecards
//                 report the likely tier (u across the lender's tiers)
//   7. Loadings   the lender's rate_adjustment rules that apply, itemised and added
//   8. Fees       the lender's fee schedule for the tier and sale type, into both comparison rates
//
// Pure functions over the policy JSON: every number traces to a rule_id in the lender's policy.

import { PARAMS } from './risk-pricing.mjs';
import jsonLogic from '../logic.mjs';

const clip = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const CMP = new Set(['<', '<=', '>', '>=']);

export const POLICY_PARAMS = {
  headroomWeight: 0.12,   // how far policy headroom moves the lender-relative risk (scaled by how many limits were tested)
  headroomCentre: 0.15,   // typical edge score: below it the customer is comfortably inside the lender's limits
  referralLoading: 0.04,  // each referral the customer triggers
  appetiteMargin: 0.05,   // R_L this far past the segment window = outside the lender's appetite
  ruleWeight: { decline: 1, refer: 0.5 },
  categoryWeight: { credit: 1, applicant: 0.8, employment: 0.9, income: 0.9, servicing: 1, asset: 0.7, loan: 0.5, limit: 0.3, bank_conduct: 0.9 },
};

// Scale over which headroom goes from "at the limit" (0) to "comfortably inside" (1), by fact.
function scaleFor(fact, limit) {
  if (/score/.test(fact)) return 150;
  if (/months|_m$|tenure/.test(fact)) return Math.max(12, Math.abs(limit) * 0.75);
  if (/years/.test(fact)) return 3;
  if (/age/.test(fact)) return 8;
  if (/pct|lvr|ratio|dsr|nsr/.test(fact)) return Math.max(10, Math.abs(limit) * 0.25);
  if (/count|enquir|rhi|dishonour/.test(fact)) return 2;
  if (/amount|income|value|price|balance|turnover|total|surplus|gross|net/.test(fact)) return Math.max(1000, Math.abs(limit) * 0.5);
  return Math.max(1, Math.abs(limit) * 0.3);
}

/** Every simple numeric comparison in a rule condition: { fact, op, limit } (fact on the left). */
function atoms(when, out = []) {
  if (!when || typeof when !== 'object') return out;
  if (Array.isArray(when)) { when.forEach((w) => atoms(w, out)); return out; }
  for (const [op, args] of Object.entries(when)) {
    if (CMP.has(op) && Array.isArray(args) && args.length === 2) {
      const [a, b] = args;
      if (a && typeof a === 'object' && typeof a.var === 'string' && Number.isFinite(b)) out.push({ fact: a.var, op, limit: b });
      else if (b && typeof b === 'object' && typeof b.var === 'string' && Number.isFinite(a)) out.push({ fact: b.var, op: { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }[op], limit: a });
    } else atoms(args, out);
  }
  return out;
}

/**
 * Headroom against the lender's decline and refer limits the customer currently passes.
 * Returns the edge score E (0 comfortable … 1 at the limit) and the limits that bind most.
 */
const COUNT_LIKE = /count|enquir|rhi|dishonour|payday|sacc|arrears|judgement|default/;
const setPath = (obj, path, v) => { const ks = path.split('.'); let o = obj; ks.slice(0, -1).forEach((k) => (o = o[k] = { ...(o[k] ?? {}) })); o[ks.at(-1)] = v; };
// Value just across the limit, so the rule's comparison becomes true
const across = (op, limit) => ({ '<': limit - 1e-6, '<=': limit, '>': limit + 1e-6, '>=': limit }[op]);

export function policyHeadroom(product, flat, nested = null) {
  const checks = [];
  for (const r of product?.rules ?? []) {
    const type = r.effect?.type;
    if (type !== 'decline' && type !== 'refer') continue;
    for (const a of atoms(r.when)) {
      if (a.fact.startsWith('lender.') || a.fact.startsWith('$')) continue;
      const v = flat[a.fact];
      if (!Number.isFinite(v)) continue;
      // The rule fires when the atom is true: the customer's limit is the boundary of that comparison.
      const fires = { '<': v < a.limit, '<=': v <= a.limit, '>': v > a.limit, '>=': v >= a.limit }[a.op];
      if (fires) continue; // already across this limit: the policy engine handles it (decline or refer)
      if (COUNT_LIKE.test(a.fact) && v === 0) continue; // a clean record against a zero-tolerance rule is not "close"
      if (a.limit === 0 && v === 0) continue; // a product feature the customer isn't using (no balloon, no add-ons)
      // Only a limit that would actually trigger the rule for this customer binds: cross it alone and re-test the rule.
      if (nested) {
        const f2 = { ...nested }; setPath(f2, a.fact, across(a.op, a.limit));
        let hit = false; try { hit = !!jsonLogic.apply(r.when, f2); } catch { hit = false; }
        if (!hit) continue;
      }
      const minimum = a.op === '<' || a.op === '<=';
      const headroom = (minimum ? v - a.limit : a.limit - v) / scaleFor(a.fact, a.limit);
      const w = POLICY_PARAMS.ruleWeight[type] * (POLICY_PARAMS.categoryWeight[r.category] ?? 0.6);
      checks.push({ ruleId: r.rule_id, kind: type, fact: a.fact, limit: a.limit, bound: minimum ? 'minimum' : 'maximum', value: v,
        headroom: round(headroom, 3), edge: round(1 - clip(headroom), 3), weight: round(w, 2), text: r.description });
    }
  }
  // One check per fact and direction: the nearest limit binds.
  const best = new Map();
  for (const c of checks) {
    const k = `${c.fact}|${c.bound}`;
    if (!best.has(k) || c.headroom < best.get(k).headroom) best.set(k, c);
  }
  const list = [...best.values()].sort((a, b) => b.edge * b.weight - a.edge * a.weight);
  if (!list.length) return { edge: null, tested: 0, binding: [] };
  const we = list.map((c) => c.edge * c.weight);
  const edge = clip(0.6 * Math.max(...we) + 0.4 * (we.reduce((s, x) => s + x, 0) / we.length));
  return { edge: round(edge, 3), tested: list.length, binding: list.filter((c) => c.edge > 0.5).slice(0, 4) };
}

/** The customer's risk as this lender's policy sees it, the lender's risk appetite and the likely internal tier. */
export function lenderRisk(risk, eng, flat) {
  const product = eng?.product;
  const head = policyHeadroom(product, flat, eng?.facts ?? null);
  const refers = eng?.refer?.length ?? 0;
  const coverage = Math.min(1, head.tested / 4);
  const shift = (head.edge === null ? 0 : POLICY_PARAMS.headroomWeight * (head.edge - POLICY_PARAMS.headroomCentre) * coverage) + POLICY_PARAMS.referralLoading * refers;
  const R = clip(risk.R + shift);
  const segment = eng?.tierSegment ?? eng?.pred?.seg ?? product?.market_segment ?? 'near_prime';
  const [L, U] = PARAMS.segmentWindows[segment] ?? PARAMS.segmentWindows.near_prime;
  const appetite = R > U + POLICY_PARAMS.appetiteMargin ? 'outside' : R > U - POLICY_PARAMS.appetiteMargin ? 'edge' : 'within';
  const tiers = product?.pricing?.tiers ?? [];
  const internal = tiers.length > 1 && tiers.every((t) => t.score_mapping === 'internal_only');
  const u = clip((R - L) / (U - L));
  const likelyTier = internal && !eng?.tier ? { index: Math.round(u * (tiers.length - 1)) + 1, of: tiers.length, label: tiers[Math.round(u * (tiers.length - 1))].label } : null;
  const loadings = (eng?.adj ?? []).map((a) => ({ ruleId: a.rule_id ?? a.code ?? null, text: a.text ?? a.description ?? a.code, ratePct: a.value }));
  return {
    R: round(R, 4), shift: round(shift, 4), segment, window: [L, U], appetite, headroom: head, referrals: refers,
    grade: eng?.tier ? { id: eng.tier, label: eng.tierLabel ?? eng.tier, rule: eng.tierRule?.rule_id ?? null, text: eng.tierRule?.text ?? null } : null,
    likelyTier, loadings, grid: eng?.cell && Number.isFinite(eng.cell.rate) ? { label: eng.cell.label ?? null, rate: eng.cell.rate } : null,
  };
}

/** Plain-words lines for the lender's policy effect on this customer's price. */
export function policyLines(lr, lender) {
  const out = [];
  if (lr.grid) out.push(`${lender}'s rate grid: ${lr.grid.label ?? 'your profile'} at ${lr.grid.rate}% p.a. before loadings and fees`);
  if (lr.grade) out.push(`${lender} grade: ${lr.grade.label}${lr.grade.text ? ` (${lr.grade.text})` : ''}`);
  if (lr.likelyTier) out.push(`Likely ${lr.likelyTier.label.toLowerCase()} of ${lr.likelyTier.of} in ${lender}'s internal scorecard`);
  for (const l of lr.loadings) out.push(`${l.ratePct > 0 ? 'Loading' : 'Discount'} ${l.ratePct > 0 ? '+' : ''}${l.ratePct}% p.a.: ${l.text}`);
  for (const b of lr.headroom.binding) out.push(`Close to ${lender}'s ${b.bound} (${b.fact} ${b.bound === 'minimum' ? '≥' : '≤'} ${b.limit}; yours ${round(b.value, 1)}): ${b.text}`);
  if (lr.appetite !== 'within') out.push(lr.appetite === 'outside' ? `Outside ${lender}'s usual risk appetite for this product: expect a decline or a referral` : `At the edge of ${lender}'s usual risk appetite`);
  return out;
}
