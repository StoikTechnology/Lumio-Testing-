// Lender score curves (score-curve-1.0): how each lender's price moves with the credit score it reads.
//
// Every lender product gets a curve r_L(s) from its own policy, on its own bureau's scale:
//
//   bands    the lender publishes score bands (score_min/score_max tiers or score-banded rate cells).
//            r_L(s) = rate of the band containing s (median of that band's rate cells).
//   anchors  the lender publishes an approximate average score per grade (MoneyPlace "avg Equifax ~760").
//            r_L(s) = piecewise-linear through (average score, grade rate).
//   assumed  internal scorecard only (BOQ, Latitude, Liberty, Pepper, Plenti PL, SocietyOne...). Each grade is placed
//            at the score where lenders that DO publish score bands charge the same relative position in their range.
//            Panel fit over 22 banded products (v = (r − r_min)/(r_max − r_min), s on the Equifax-equivalent scale):
//              v(s) = 1 / (1 + e^{k(s − s0)})       prime k 0.0075, s0 654 (n 71, rmse 0.25)
//                                                   specialist k 0.030, s0 544 (n 24, rmse 0.05)
//                                                   near prime: midpoint, k 0.0125, s0 599
//            so grade i with relative rate v_i sits at  s_i = s0 + ln(1/v_i − 1)/k,  v_i clipped to [0.15, 0.85] (best and worst grades sit at
//            about 885 and 425 for prime lenders, 600 and 485 for specialists).
//   none     one rate or an asset-class grid: the score gates eligibility only.
//
// The customer's score ŝ (credit-bureau.mjs) carries a standard error σ, so the expected curve rate is
//   E[r_L] = ∫ r_L(x) · φ((x − ŝ)/σ)/σ dx      (40-point midpoint rule over ±4σ)
// which blurs a band edge when the score was converted from another bureau.
//
// Rate for the score, inside the lender's active range [lo, hi]:
//   within a matched score band:  r_s = lo + (hi − lo) · (b_hi − ŝ)/(b_hi − b_lo)   (linear by score inside a band)
//   otherwise:                    r_s = clip(E[r_L], lo, hi)   (curve built from the cells for this term and condition)
// Blend with the risk model's placement (anika-pricing-2.1):
//   r = w · (r_s + loadings) + (1 − w) · r_risk
// w is the share of the lender's price the score explains: bands 0.55, anchors 0.40, assumed 0.25 (0.15 when the
// lender names no bureau), none 0. When the engine has only the lender's headline rate, w rises to 0.85 / 0.60 / 0.35 / 0.20. These are expert priors: refit them from recorded quotes (calibrate()).
//
// A logistic fit r(s) = r_min + (r_max − r_min) / (1 + e^{k(s − s0)}) is reported for every curve (k, s0, rmse) so
// lenders can be compared on one footing: the slope at s0 is −(r_max − r_min)·k/4 % p.a. per point.

import { scaleKey, toCommon, fromCommon } from './credit-bureau.mjs';

export const SCORE_CURVE_VERSION = 'score-curve-1.0';
export const CURVE_PARAMS = {
  weight: { bands: 0.55, anchors: 0.40, assumed: 0.25, assumed_no_bureau: 0.15, none: 0 },
  // When the engine only has the lender's headline rate (plus a peer spread), the lender's own score pricing is the
  // better evidence: weights rise to these.
  headlineWeight: { bands: 0.85, anchors: 0.60, assumed: 0.35, assumed_no_bureau: 0.20, none: 0 },
  // Panel score-position curves by market segment (fitted 30 Nov 2026 from the banded products; refit with panelFit())
  panel: { prime: { k: 0.0075, s0: 654 }, near_prime: { k: 0.0125, s0: 599 }, sub_prime: { k: 0.03, s0: 544 } },
  openBandWidth: 150, // width assumed for an open-ended top band (e.g. "951+")
  intervalShrink: 0.5, // how much a known, exact lender score narrows the interval (× w)
};

const clip = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
// Normal quadrature: 40 midpoints over ±4σ (exact enough for step-shaped band curves)
const QZ = Array.from({ length: 40 }, (_, i) => -4 + (i + 0.5) * 0.2);
const QW = (() => { const w = QZ.map((z) => Math.exp(-z * z / 2)); const t = w.reduce((a, b) => a + b, 0); return w.map((x) => x / t); })();

/** Rate of each tier: median of its rate cells (the cells carry term, asset age and sale type variants). */
// A cell can serve several grades (tier_ids) and give a range (rate_min–rate_max): the grades are assumed to
// split that range evenly, best grade lowest:  r_j = rate_min + (j + ½)/k · (rate_max − rate_min).
// Cells for this loan: the customer's term and vehicle condition when the cell states them (falls back to all cells).
function cellsFor(product, loan = {}) {
  const all = product?.pricing?.rate_cells ?? [];
  const t = loan.term, cond = loan.condition;
  const fit = all.filter((c) => (t == null || ((c.term_min_months ?? 0) <= t && t <= (c.term_max_months ?? 1e9)))
    && (cond == null || !c.asset_condition || c.asset_condition === cond || (c.asset_condition === 'new_or_demo' && ['new', 'demo'].includes(cond))));
  return fit.length ? fit : all;
}

function tierRates(product, loan) {
  const cells = cellsFor(product, loan);
  const order = (product?.pricing?.tiers ?? []).map((t) => t.tier_id);
  const vals = Object.fromEntries(order.map((id) => [id, []]));
  for (const c of cells) {
    const ids = c.tier_ids ?? (c.tier_id ? [c.tier_id] : []);
    const ranked = ids.filter((id) => id in vals).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    ranked.forEach((id, j) => {
      let r = c.rate ?? c.base_rate;
      if (!Number.isFinite(r) && Number.isFinite(c.rate_min)) r = Number.isFinite(c.rate_max) ? c.rate_min + (j + 0.5) / ranked.length * (c.rate_max - c.rate_min) : c.rate_min;
      if (Number.isFinite(r)) vals[id].push(r);
    });
  }
  const out = {};
  for (const t of product?.pricing?.tiers ?? []) {
    const r = median(vals[t.tier_id]) ?? median([t.rate, t.rate_min, t.rate_max, t.base_rate].filter(Number.isFinite));
    if (Number.isFinite(r)) out[t.tier_id] = r;
  }
  return out;
}

// Score bounds written inside a cell's condition, e.g. {">=":[{"var":"credit.equifax_comprehensive"},640]}
const SCORE_VAR = /^(credit\.(equifax_comprehensive|equifax_one_score|equifax_consumer_only|experian_score|illion_score|illion_one_score)|business\.director_min_score)$/;
function scoreBounds(when, acc = { lo: null, hi: null, fact: null }) {
  if (!when || typeof when !== 'object') return acc;
  if (Array.isArray(when)) { when.forEach((w) => scoreBounds(w, acc)); return acc; }
  for (const [op, args] of Object.entries(when)) {
    if (['>=', '>', '<=', '<'].includes(op) && Array.isArray(args) && args[0]?.var && SCORE_VAR.test(args[0].var) && Number.isFinite(args[1])) {
      acc.fact = args[0].var;
      if (op === '>=' || op === '>') acc.lo = Math.max(acc.lo ?? -Infinity, args[1] + (op === '>' ? 1 : 0));
      else acc.hi = Math.min(acc.hi ?? Infinity, args[1] - (op === '<' ? 1 : 0));
    } else scoreBounds(args, acc);
  }
  return acc;
}
const FACT_SCALE = { 'credit.equifax_comprehensive': 'equifax_comprehensive', 'credit.equifax_one_score': 'equifax_one_score', 'credit.equifax_consumer_only': 'equifax_consumer_only',
  'credit.illion_score': 'illion', 'credit.illion_one_score': 'illion', 'business.director_min_score': 'equifax_director' };

/** Build the curve for one lender product. policyDate decides the Experian scale its cut-offs were written on. */
export function buildCurve(product, { policyDate = null, segment = null, loan = {} } = {}) {
  const pr = { ...(product?.pricing ?? {}), rate_cells: cellsFor(product, loan) };
  const tiers = pr.tiers ?? [];
  const rates = tierRates(product, loan);
  const seg = segment ?? product?.market_segment ?? 'near_prime';
  const bureauTier = tiers.find((t) => t.score_bureau && t.score_bureau !== 'internal');
  const reqScore = (product?.credit?.scores ?? []).find((s) => s.bureau !== 'internal');
  const scale = bureauTier ? scaleKey(bureauTier.score_bureau, bureauTier.score_type, policyDate) : reqScore ? scaleKey(reqScore.bureau, reqScore.score_type, policyDate) : 'equifax_comprehensive';
  const base = { version: SCORE_CURVE_VERSION, scale, segment: seg, minScore: reqScore?.min ?? null };

  // 1. Published score bands (tiers)
  const banded = tiers.filter((t) => (t.score_min != null || t.score_max != null) && t.score_mapping !== 'internal_only' && t.score_mapping !== 'approximate_average');
  if (banded.length >= 2 && banded.some((t) => Number.isFinite(rates[t.tier_id]))) {
    const all = banded.filter((t) => Number.isFinite(rates[t.tier_id])).map((t) => ({ tierId: t.tier_id, label: t.label, lo: t.score_min ?? 0, hi: t.score_max ?? null, rate: rates[t.tier_id] }));
    // Two grades from the same score (e.g. BFS Tier 4 and BFS Plus): the standard (cheaper) grade sets the curve
    const bands = [...new Map(all.sort((a, b) => b.rate - a.rate).map((b) => [b.lo, b])).values()];
    if (bands.length >= 2) return finish({ ...base, kind: 'bands', bands });
  }
  // 1b. Score-banded rate cells without tiers (MONEYME personal loan)
  const sc = (pr.rate_cells ?? []).filter((c) => Number.isFinite(c.score_min));
  if (sc.length) {
    const by = new Map();
    for (const c of sc) { const k = c.score_min; by.set(k, [...(by.get(k) ?? []), c]); }
    const bands = [...by.entries()].map(([lo, cs]) => ({ tierId: null, label: `${lo}${cs[0].score_max ? `–${cs[0].score_max}` : '+'}`, lo, hi: cs[0].score_max ?? null, rate: median(cs.map((c) => c.rate)) }));
    return finish({ ...base, kind: 'bands', bands });
  }
  // 1c. Score bounds written inside rate-cell conditions (Wisr vehicle and motorbike grids)
  const inCells = (pr.rate_cells ?? []).map((c) => ({ c, b: scoreBounds(c.when) })).filter((x) => x.b.fact && (x.b.lo != null || x.b.hi != null) && Number.isFinite(x.c.rate));
  // Cells often split by another factor too (Wisr: homeowners one rate at 450+, renters by score band). Use the
  // group whose rate actually steps with score: the label without its score text, with the most distinct bands.
  const groupOf = (c) => (c.label ?? '').replace(/\d{3,4}\s*[-–+]?\s*\d{0,4}\+?/g, '').trim().toLowerCase();
  const groups = new Map();
  for (const x of inCells) groups.set(groupOf(x.c), [...(groups.get(groupOf(x.c)) ?? []), x]);
  const scoreGroup = [...groups.values()].sort((a, b) => new Set(b.map((x) => `${x.b.lo}|${x.b.hi}`)).size - new Set(a.map((x) => `${x.b.lo}|${x.b.hi}`)).size)[0] ?? [];
  const keys = new Set(scoreGroup.map((x) => `${x.b.lo}|${x.b.hi}`));
  if (keys.size >= 2) {
    const by = new Map();
    for (const { c, b } of scoreGroup) { const k = `${b.lo ?? 0}|${b.hi ?? ''}`; by.set(k, [...(by.get(k) ?? []), c.rate]); }
    const all = [...by.entries()].map(([k, rs]) => { const [lo, hi] = k.split('|'); return { tierId: null, label: `${lo}${hi ? `–${hi}` : '+'}`, lo: Number(lo), hi: hi ? Number(hi) : null, rate: median(rs) }; });
    const bands = [...new Map(all.sort((a, b) => b.rate - a.rate).map((b) => [b.lo, b])).values()];
    if (bands.length >= 2) return finish({ ...base, scale: FACT_SCALE[inCells[0].b.fact] ?? base.scale, kind: 'bands', bands, source: 'cell_conditions' });
  }
  // 2. Approximate average score per grade
  const approx = tiers.filter((t) => t.score_mapping === 'approximate_average');
  if (approx.length >= 2) {
    const anchors = approx.map((t) => ({ tierId: t.tier_id, label: t.label, s: Number((t.label.match(/~\s*(\d{3,4})/) ?? [])[1]), rate: rates[t.tier_id] }))
      .filter((a) => Number.isFinite(a.s) && Number.isFinite(a.rate));
    if (anchors.length >= 2) return finish({ ...base, kind: 'anchors', anchors });
  }
  // 3. Internal scorecard: grades assumed to split the lender's score window evenly
  const graded = tiers.filter((t) => Number.isFinite(rates[t.tier_id]));
  if (graded.length >= 2) {
    const { k, s0 } = CURVE_PARAMS.panel[seg] ?? CURVE_PARAMS.panel.near_prime;
    const rs = graded.map((t) => rates[t.tier_id]);
    const lo = Math.min(...rs), hi = Math.max(...rs);
    const minCommon = reqScore?.min != null ? toCommon(scale, reqScore.min) : 0;
    const anchors = [...graded].sort((a, b) => rates[a.tier_id] - rates[b.tier_id]).map((t) => {
      const v = clip(hi > lo ? (rates[t.tier_id] - lo) / (hi - lo) : 0.5, 0.15, 0.85);
      const sc = Math.max(minCommon, Math.min(1200, s0 + Math.log(1 / v - 1) / k));
      return { tierId: t.tier_id, label: t.label, s: Math.round(fromCommon(scale, sc)), rate: rates[t.tier_id] };
    });
    return finish({ ...base, kind: 'assumed', anchors, panel: { k, s0 }, namedBureau: !!(bureauTier || reqScore) });
  }
  return { ...base, kind: 'none', weight: 0, rMin: null, rMax: null, fit: null };
}

// Grades that land on the same score are merged (mean rate), then the rate is made non-increasing in score by
// pool-adjacent-violators: a better score never prices worse on an interpolated curve.
function monotone(anchors) {
  const by = new Map();
  for (const a of [...anchors].sort((x, y) => x.s - y.s)) by.set(a.s, [...(by.get(a.s) ?? []), a]);
  const blocks = [...by.entries()].map(([s, as]) => ({ s: [s], n: as.length, rate: as.reduce((t, a) => t + a.rate, 0) / as.length, labels: as.map((a) => a.label) }));
  for (let i = 0; i < blocks.length - 1;) {
    if (blocks[i].rate < blocks[i + 1].rate) { // rate rises with score: pool
      const a = blocks[i], b = blocks[i + 1];
      blocks.splice(i, 2, { s: [...a.s, ...b.s], n: a.n + b.n, rate: (a.rate * a.n + b.rate * b.n) / (a.n + b.n), labels: [...a.labels, ...b.labels] });
      if (i > 0) i--;
    } else i++;
  }
  return blocks.flatMap((b) => b.s.map((s) => ({ s, rate: b.rate, label: b.labels.join(' / ') })))
    .filter((a, i, arr) => i === 0 || a.s !== arr[i - 1].s);
}

function finish(c) {
  if (c.anchors) { c.gradeAnchors = c.anchors; c.anchors = monotone(c.anchors); }
  const pts = c.kind === 'bands' ? c.bands.map((b) => [mid(b), b.rate]) : c.anchors.map((a) => [a.s, a.rate]);
  const rs = pts.map((p) => p[1]);
  c.rMin = Math.min(...rs); c.rMax = Math.max(...rs);
  c.weight = c.kind === 'assumed' && !c.namedBureau ? CURVE_PARAMS.weight.assumed_no_bureau : CURVE_PARAMS.weight[c.kind];
  if (c.rMax - c.rMin < 0.05) { c.weight = 0; c.flat = true; }
  c.fit = fitLogistic(pts, c.rMin, c.rMax);
  return c;
}
const mid = (b) => (b.hi != null ? (b.lo + b.hi) / 2 : b.lo + CURVE_PARAMS.openBandWidth / 2);

/** Least-squares logistic fit by grid search (k, s0). */
export function fitLogistic(pts, rMin, rMax) {
  if (pts.length < 2 || rMax - rMin < 0.05) return null;
  let best = null;
  for (let k = 0.002; k <= 0.05; k += 0.001) {
    for (let s0 = 300; s0 <= 1000; s0 += 5) {
      let sse = 0;
      for (const [s, r] of pts) { const f = rMin + (rMax - rMin) / (1 + Math.exp(k * (s - s0))); sse += (f - r) ** 2; }
      if (!best || sse < best.sse) best = { k, s0, sse };
    }
  }
  return { k: round(best.k, 3), s0: best.s0, rmse: round(Math.sqrt(best.sse / pts.length)), slopePer100: round(-(rMax - rMin) * best.k / 4 * 100) };
}

/** The curve's rate at one score (no uncertainty). */
export function curveRate(c, s) {
  if (!c || c.kind === 'none') return null;
  if (c.kind === 'bands') {
    const sorted = [...c.bands].sort((a, b) => a.lo - b.lo);
    let hit = sorted[0];
    for (const b of sorted) if (s >= b.lo) hit = b;
    return hit.rate;
  }
  const a = [...c.anchors].sort((x, y) => x.s - y.s);
  if (s <= a[0].s) return a[0].rate;
  if (s >= a[a.length - 1].s) return a[a.length - 1].rate;
  for (let i = 0; i < a.length - 1; i++) if (s <= a[i + 1].s) return a[i].rate + (s - a[i].s) * (a[i + 1].rate - a[i].rate) / (a[i + 1].s - a[i].s);
  return null;
}

/** Expected curve rate when the score is uncertain: E[r] under N(ŝ, σ). */
export function expectedRate(c, s, sigma = 0) {
  if (!sigma) return curveRate(c, s);
  return QZ.reduce((acc, z, i) => acc + QW[i] * curveRate(c, s + sigma * z), 0);
}

/**
 * Where the customer's score puts them in the lender's active range.
 * sc: scoreForLender() on the curve's scale. tierId: the tier the engine matched (if any).
 */
export function scorePosition(c, sc, { tierId = null } = {}) {
  if (!c || c.kind === 'none' || !c.weight || !sc) return null;
  const s = sc.scale === c.scale ? sc.value : Math.round(fromCommon(c.scale, sc.common));
  const sigma = sc.sigma ?? 0;
  const band = c.kind === 'bands' ? c.bands.find((b) => (tierId ? b.tierId === tierId : s >= b.lo && (b.hi == null || s <= b.hi))) : null;
  let u = null, method;
  const r = expectedRate(c, s, sigma);
  if (band && tierId && band.tierId === tierId) {
    // The engine already priced inside this band's own range: place the score within the band
    const hi = band.hi ?? band.lo + CURVE_PARAMS.openBandWidth;
    u = clip((hi - s) / Math.max(1, hi - band.lo)); method = 'within_band';
  } else method = sigma ? 'expected_over_bands' : 'curve';
  return { score: s, sigma, u: u == null ? null : round(u, 3), weight: c.weight, method, band: band?.label ?? null, curveRate: round(r) };
}

/** Blend the score position into the risk model's placement inside [lo, hi]. */
export function blendRate({ lo, hi, load = 0, mode = 'range' }, placed, pos, { exact = false, kind = null, namedBureau = true } = {}) {
  if (!pos || !Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return null;
  if (mode === 'headline' && kind) pos = { ...pos, weight: CURVE_PARAMS.headlineWeight[kind === 'assumed' && !namedBureau ? 'assumed_no_bureau' : kind] ?? pos.weight };
  // Within a matched band: position in the band's own range. Otherwise the curve's own rate (the lender's rate for
  // that score, from its cells for this term and condition), kept inside the range.
  // Only when [lo, hi] is the band's own range: with just the lender's headline range (no rate cell matched yet),
  // a position inside the band says nothing about where in the whole product range the rate sits, so use the
  // band's own rate from the curve.
  const inBand = pos.u != null && mode !== 'headline';
  const rScore = inBand ? lo + (hi - lo) * pos.u + load : Math.min(hi, Math.max(lo, pos.curveRate)) + load;
  const w = pos.weight;
  const rate = w * rScore + (1 - w) * placed.rate;
  const q = exact ? 1 : clip(1 - (pos.sigma ?? 0) / 100);
  const shrink = 1 - CURVE_PARAMS.intervalShrink * w * q;
  const half = ((placed.high - placed.low) / 2) * shrink;
  return { rate: round(rate), low: round(Math.max(lo + load, rate - half)), high: round(Math.min(hi + load, rate + half)), scoreRate: round(rScore), effect: round(rate - placed.rate), weight: w };
}

/** Refit the panel score-position curves from a set of policies: { prime: {k, s0, n, rmse}, ... }. */
export function panelFit(policies) {
  const pts = { prime: [], near_prime: [], sub_prime: [] };
  for (const pol of policies) for (const p of pol.products ?? []) {
    const c = buildCurve(p, { policyDate: pol.version?.effective_from });
    if (!['bands', 'anchors'].includes(c.kind) || !c.weight) continue;
    const raw = c.kind === 'bands' ? c.bands.map((b) => [mid(b), b.rate]) : c.anchors.map((a) => [a.s, a.rate]);
    for (const [s, r] of raw) pts[c.segment]?.push([toCommon(c.scale, s), (r - c.rMin) / (c.rMax - c.rMin)]);
  }
  const out = {};
  for (const [seg, P] of Object.entries(pts)) {
    let best = null;
    for (let k = 0.003; k <= 0.04; k += 0.0005) for (let s0 = 400; s0 <= 850; s0 += 2) {
      let e = 0; for (const [s, v] of P) e += (1 / (1 + Math.exp(k * (s - s0))) - v) ** 2;
      if (!best || e < best.e) best = { k: round(k, 4), s0, e };
    }
    out[seg] = best ? { k: best.k, s0: best.s0, n: P.length, rmse: round(Math.sqrt(best.e / Math.max(1, P.length)), 3) } : null;
  }
  return out;
}
