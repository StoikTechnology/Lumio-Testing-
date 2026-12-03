// Interpret reported monthly codes. Use the historical X alias only for a
// report whose glossary documents it. Retain coverage alongside the maximum.
export function summarizeRepaymentHistory(codes, { legacyX = false } = {}) {
  if (!Array.isArray(codes)) throw new TypeError('Expected monthly RHI codes');
  const buckets = codes.map(code => {
    if (code == null || code === '') return null;
    const key = String(code).trim().toUpperCase();
    if (/^[0-7]$/.test(key)) return Number(key);
    if (key === 'X' && legacyX) return 7;
    if (['C', 'R'].includes(key)) return null;
    throw new RangeError('Check the report glossary for RHI code ' + key);
  });
  const observed = buckets.filter(bucket => bucket !== null);
  return { monthsReported: observed.length, monthsUnavailable: codes.length - observed.length,
    maxReportedBucket: observed.length ? Math.max(...observed) : null };
}
