// Credit bureau scores (bureau-1.0): every Australian consumer score the panel uses, on one common scale.
//
// Lenders read different scores: Equifax comprehensive (CCR), Equifax One Score, the Equifax consumer-only
// (negative-only, the old "Veda" score), Experian, illion (now part of Experian), and director scores for
// business loans. A customer usually holds one or two of these. This module reads the score each lender
// actually uses, and when the customer doesn't hold it, converts the nearest score they do hold.
//
// Common scale: Equifax comprehensive, 0–1200 ("Equifax-equivalent", s*).
// Conversion: band-anchored, piecewise-linear (equipercentile) maps. Each bureau's published band edges are
// assumed to sit at the same population rank as the matching Equifax band edge:
//
//   s* = E(x) = e_k + (x − b_k) · (e_{k+1} − e_k) / (b_{k+1} − b_k)     for b_k ≤ x < b_{k+1}
//
// and the inverse to read s* on a lender's own scale. A converted score carries a standard error σ (points on the
// common scale) that widens the rate interval and blurs score-band edges (see lender-score-curve.mjs).

const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Equifax comprehensive bands (0–1200): the common scale. Source: Equifax score bands as published by Canstar. */
export const EQUIFAX_BANDS = [
  { label: 'Below average', min: 0, max: 459 },
  { label: 'Average', min: 460, max: 660 },
  { label: 'Good', min: 661, max: 734 },
  { label: 'Very good', min: 735, max: 852 },
  { label: 'Excellent', min: 853, max: 1200 },
];

/**
 * Each score's scale and its anchor map to the Equifax-equivalent scale: [[own score, Equifax-equivalent], ...].
 * sigma: standard error (common-scale points) when this score stands in for a different score type.
 */
export const SCALES = {
  equifax_comprehensive: { label: 'Equifax comprehensive (CCR)', max: 1200, anchors: [[0, 0], [1200, 1200]], sigma: 0,
    note: 'The common scale. Equifax Score using comprehensive credit reporting data.' },
  equifax_one_score: { label: 'Equifax One Score', max: 1200, anchors: [[0, 0], [1200, 1200]], sigma: 35,
    note: 'Next-generation Equifax score (CCR, 2 years of repayment history, 5 years of enquiry and default trends, BNPL; geodemographic data for thin files). Same 0–1200 scale assumed; Equifax says its averages run slightly lower than the earlier score.' },
  equifax_consumer_only: { label: 'Equifax consumer-only (Veda)', max: 1200, anchors: [[0, 0], [1200, 1200]], sigma: 45,
    note: 'Negative-only score (defaults, enquiries, court actions; no repayment history). Veda was Equifax\'s name until 13 March 2017, so a "Veda score" today is this score.' },
  equifax_director: { label: 'Equifax director score', max: 1200, anchors: [[0, 0], [1200, 1200]], sigma: 15,
    note: 'The director\'s personal Equifax score, used by commercial lenders. Same person, same scale.' },
  experian_legacy: { label: 'Experian (0–1000, before April 2026)', max: 1000, anchors: [[0, 0], [550, 460], [625, 661], [700, 735], [800, 853], [1000, 1200]], sigma: 60,
    note: 'Bands: Low 0–549, Fair 550–624, Good 625–699, Great 700–799, Excellent 800–1000.' },
  experian_2026: { label: 'Experian (0–1200, from April 2026)', max: 1200, anchors: [[0, 0], [300, 460], [500, 661], [700, 735], [800, 853], [1200, 1200]], sigma: 60,
    note: 'Experian and illion have operated as one credit reporting body under the Experian name since 1 April 2026. Bands: Low 0–299, Fair 300–499, Good 500–699, Great 700–799, Excellent 800–1200. ClearScore still shows a 0–1000 scale: confirm with Experian.' },
  illion: { label: 'illion (0–1000)', max: 1000, anchors: [[0, 0], [300, 460], [500, 661], [700, 735], [800, 853], [1000, 1200]], sigma: 60,
    note: 'Bands: Low 1–299, Fair 300–499, Good 500–699, Great 700–799, Excellent 800–1000. Consumer data now consolidated into Experian.' },
};

/** Where each score lives in the facts. */
const FACT = {
  equifax_comprehensive: 'credit.equifax_comprehensive', equifax_one_score: 'credit.equifax_one_score', equifax_consumer_only: 'credit.equifax_consumer_only',
  equifax_director: 'business.director_min_score', illion: 'credit.illion_score', illion_one: 'credit.illion_one_score', experian: 'credit.experian_score',
};
export const EXPERIAN_RESCALE_DATE = '2026-04-01';

/** The scale a lender's Experian cut-offs were written on: the policy's effective date decides. */
export const experianScaleFor = (dateIso) => (dateIso && dateIso >= EXPERIAN_RESCALE_DATE ? 'experian_2026' : 'experian_legacy');

/** Piecewise-linear map through anchors. */
function interp(anchors, x, inverse = false) {
  const pts = inverse ? anchors.map(([a, b]) => [b, a]) : anchors;
  const lo = pts[0][0], hi = pts[pts.length - 1][0];
  const v = clip(x, lo, hi);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    if (v <= x1) return y0 + (v - x0) * (y1 - y0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

export const toCommon = (scale, x) => interp(SCALES[scale].anchors, x);
export const fromCommon = (scale, s) => interp(SCALES[scale].anchors, s, true);

/** The lender's score as a scale key: { bureau, score_type } from the policy → SCALES key. */
export function scaleKey(bureau, type, policyDate) {
  if (bureau === 'equifax') return { comprehensive: 'equifax_comprehensive', one_score: 'equifax_one_score', consumer_only: 'equifax_consumer_only', director: 'equifax_director', commercial: 'equifax_director' }[type] ?? 'equifax_comprehensive';
  if (bureau === 'illion') return 'illion';
  if (bureau === 'experian') return experianScaleFor(policyDate);
  return null;
}

/** Every score the customer holds, as { scale, value, common }. Experian: scale from credit.experian_score_scale (1000|1200) or the report date. */
export function heldScores(f, asOf) {
  const out = [];
  const add = (scale, v) => { if (Number.isFinite(v) && v >= 0) out.push({ scale, value: v, common: toCommon(scale, Math.min(v, SCALES[scale].max)) }); };
  add('equifax_comprehensive', f[FACT.equifax_comprehensive]);
  add('equifax_one_score', f[FACT.equifax_one_score]);
  add('equifax_consumer_only', f[FACT.equifax_consumer_only] ?? f['credit.veda_score']);
  add('equifax_director', f[FACT.equifax_director]);
  add('illion', f[FACT.illion] ?? f[FACT.illion_one]);
  const ex = f[FACT.experian];
  // An Experian score the journey estimated from Equifax isn't a second opinion: convert from the score actually held
  if (Number.isFinite(ex) && f['credit.experian_score_estimated'] !== true) {
    const declared = f['credit.experian_score_scale'];
    const sc = declared === 1000 ? 'experian_legacy' : declared === 1200 ? 'experian_2026' : ex > 1000 ? 'experian_2026' : experianScaleFor(f['credit.report_date'] ?? asOf);
    add(sc, ex);
  }
  return out;
}

/** Standard error of reading `target` from `held`: 0 for the same score; else the larger of the two scales' σ (root-sum-square for two conversions). */
function sigmaBetween(held, target) {
  if (held === target) return 0;
  const sameExperian = held.startsWith('experian') && target.startsWith('experian');
  if (sameExperian) return 20; // same bureau, rescaled
  if (held.startsWith('equifax') && target.startsWith('equifax')) return Math.max(SCALES[held].sigma, SCALES[target].sigma);
  return Math.hypot(SCALES[held].sigma || 15, SCALES[target].sigma || 15);
}

/**
 * The score this lender reads, for this customer: its own score when held, else the best conversion.
 * Returns { scale, value (lender's own scale), common (Equifax-equivalent), sigma, from, exact } or null.
 */
export function scoreForLender(product, f, { asOf, policyDate, business = false } = {}) {
  const req = (product?.credit?.scores ?? []).filter((s) => s.bureau !== 'internal');
  const tierScore = (product?.pricing?.tiers ?? []).find((t) => t.score_bureau && t.score_bureau !== 'internal');
  // The scale the lender prices on (its score tiers) comes first, then its minimum-score bureau
  const wants = [tierScore ? scaleKey(tierScore.score_bureau, tierScore.score_type, policyDate) : null, ...req.map((s) => scaleKey(s.bureau, s.score_type, policyDate))]
    .filter(Boolean);
  const target = wants[0] ?? (business ? 'equifax_director' : 'equifax_comprehensive');
  const held = heldScores(f, asOf);
  if (!held.length) return null;
  const ranked = held.map((h) => ({ ...h, sigma: sigmaBetween(h.scale, target) })).sort((a, b) => a.sigma - b.sigma);
  const best = ranked[0];
  // Two or more conversions of similar quality: inverse-variance weighted mean on the common scale
  const usable = ranked.filter((h) => h.sigma <= best.sigma + 10);
  let common = best.common, sigma = best.sigma;
  if (usable.length > 1 && best.sigma > 0) {
    const w = usable.map((h) => 1 / Math.max(h.sigma, 1) ** 2);
    common = usable.reduce((s, h, i) => s + w[i] * h.common, 0) / w.reduce((a, b) => a + b, 0);
    sigma = 1 / Math.sqrt(w.reduce((a, b) => a + b, 0));
  }
  return { scale: target, label: SCALES[target].label, value: Math.round(fromCommon(target, common)), common: Math.round(common), sigma: Math.round(sigma),
    from: best.scale === target ? null : usable.map((h) => `${SCALES[h.scale].label} ${h.value}`).join(' + '), exact: best.sigma === 0 };
}

export const equifaxBand = (common) => EQUIFAX_BANDS.find((b) => common >= b.min && common <= b.max)?.label ?? null;
