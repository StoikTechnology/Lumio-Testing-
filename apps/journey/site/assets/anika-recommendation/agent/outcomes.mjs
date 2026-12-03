// Anika outcome learning. Every lender decision and quote is recorded against the recommendation that produced
// it; calibrate() turns those records into
//   approval: P(lender approves) = sigmoid(a * outlook/100 + b), fitted globally and per lender (shrunk to global)
//   rate:     a per-lender offset (actual quoted rate - indicative rate), shrunk towards zero
// recommend() uses a calibration only when it has enough records (minRecords, default 30 overall). Until then
// approvalProbability stays null and the outlook index is shown as an uncalibrated index, never as a probability.

const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const APPROVED = new Set(['approved', 'conditionally_approved', 'settled']);
const DECIDED = new Set(['approved', 'conditionally_approved', 'settled', 'declined']);

export function createOutcomeStore(records = []) {
  const rows = [...records];
  return {
    record(event) {
      const e = validate(event);
      rows.push(e);
      return e;
    },
    all: () => rows.slice(),
    toJSON: () => rows.slice(),
  };
}

function validate(e) {
  if (!e || typeof e !== 'object') throw new TypeError('Outcome must be an object');
  const { lenderId, productId, outcome, outlookScore = null, indicativeRate = null, quotedRate = null, asOf } = e;
  if (typeof lenderId !== 'string' || !lenderId) throw new TypeError('lenderId is required');
  if (!['approved', 'conditionally_approved', 'declined', 'referred', 'withdrawn', 'settled', 'quoted'].includes(outcome)) {
    throw new TypeError('outcome must be approved, conditionally_approved, declined, referred, withdrawn, settled or quoted');
  }
  for (const [k, v] of Object.entries({ outlookScore, indicativeRate, quotedRate })) {
    if (v !== null && !(Number.isFinite(v) && v >= 0)) throw new TypeError(k + ' must be a non-negative number or null');
  }
  if (outlookScore !== null && outlookScore > 100) throw new TypeError('outlookScore is 0-100');
  return { lenderId, productId: productId ?? null, outcome, outlookScore, indicativeRate, quotedRate,
    segment: e.segment ?? null, recommendationId: e.recommendationId ?? null, asOf: asOf ?? null };
}

// Logistic regression on one feature with an L2 pull towards a prior (Newton steps).
function fitLogistic(points, prior = { a: 6, b: -3.5 }, lambda = 2) {
  let a = prior.a, b = prior.b;
  for (let it = 0; it < 50; it++) {
    let ga = lambda * (a - prior.a), gb = lambda * (b - prior.b), haa = lambda, hab = 0, hbb = lambda;
    for (const { x, y } of points) {
      const p = sigmoid(a * x + b), w = p * (1 - p);
      ga += (p - y) * x; gb += p - y;
      haa += w * x * x; hab += w * x; hbb += w;
    }
    const det = haa * hbb - hab * hab;
    if (!(det > 1e-12)) break;
    const da = (hbb * ga - hab * gb) / det, db = (haa * gb - hab * ga) / det;
    a -= da; b -= db;
    if (Math.abs(da) + Math.abs(db) < 1e-9) break;
  }
  return { a, b };
}

export function calibrate(records, { minRecords = 30, lenderShrink = 20, rateShrink = 10, version } = {}) {
  const rows = Array.isArray(records) ? records : records?.all?.() ?? [];
  const decided = rows.filter((r) => DECIDED.has(r.outcome) && r.outlookScore !== null)
    .map((r) => ({ lenderId: r.lenderId, x: r.outlookScore / 100, y: APPROVED.has(r.outcome) ? 1 : 0 }));
  const approval = { n: decided.length, ready: decided.length >= minRecords, global: null, byLender: {} };
  if (decided.length) {
    approval.global = fitLogistic(decided);
    const ids = [...new Set(decided.map((d) => d.lenderId))];
    for (const id of ids) {
      const pts = decided.filter((d) => d.lenderId === id);
      const own = fitLogistic(pts, approval.global, 2);
      const w = pts.length / (pts.length + lenderShrink); // more records, more weight on the lender's own curve
      approval.byLender[id] = { n: pts.length, a: w * own.a + (1 - w) * approval.global.a, b: w * own.b + (1 - w) * approval.global.b };
    }
  }
  const priced = rows.filter((r) => Number.isFinite(r.quotedRate) && Number.isFinite(r.indicativeRate));
  const rate = { n: priced.length, byLender: {} };
  for (const id of [...new Set(priced.map((r) => r.lenderId))]) {
    const pts = priced.filter((r) => r.lenderId === id);
    const sum = pts.reduce((s, r) => s + (r.quotedRate - r.indicativeRate), 0);
    const mae = pts.reduce((s, r) => s + Math.abs(r.quotedRate - r.indicativeRate), 0) / pts.length;
    rate.byLender[id] = { n: pts.length, offset: sum / (pts.length + rateShrink), maeBefore: mae };
  }
  return { version: version ?? `anika-calibration-${new Date().toISOString().slice(0, 10)}-n${rows.length}`, minRecords, approval, rate };
}

export function approvalFromCalibration(calibration, lenderId, outlookScore) {
  const c = calibration?.approval;
  if (!c?.ready || !c.global || !Number.isFinite(outlookScore)) return null;
  const k = c.byLender[lenderId] ?? c.global;
  return { value: sigmoid(k.a * outlookScore / 100 + k.b), calibrated: true, modelVersion: calibration.version,
    basis: c.byLender[lenderId] ? `lender curve, ${c.byLender[lenderId].n} decisions (shrunk to ${c.n} overall)` : `all-lender curve, ${c.n} decisions` };
}

export function rateOffset(calibration, lenderId) {
  const r = calibration?.rate?.byLender?.[lenderId];
  return r ? { offset: r.offset, n: r.n } : null;
}
