import { scenarioCost } from './risk-output.mjs';

// Terms come from the lender quote or an authorised policy configuration.
// A broker request supplies only origination, discount and margin.
export function priceBrokerScenario(terms, request = {}) {
  const { regime, amount, rate: baseRate, months, balloon = 0, fees = [],
    maxOrigination = 0, maxDiscount = 0, maxMargin = 0, financeOrigination = false } = terms;
  const { origination = 0, discount = 0, margin = 0 } = request;
  const nonnegative = value => Number.isFinite(value) && value >= 0;
  if (!['consumer', 'commercial'].includes(regime) ||
      ![baseRate, maxOrigination, maxDiscount, maxMargin, origination, discount, margin].every(nonnegative)) {
    throw new RangeError('Invalid pricing terms or broker adjustment');
  }
  if (origination > maxOrigination || discount > maxDiscount || discount > baseRate ||
      margin > (regime === 'commercial' ? maxMargin : 0) || (discount && margin)) {
    throw new RangeError('Adjustment exceeds the authorised terms');
  }
  if (fees.some(fee => !nonnegative(fee.amount) || !['upfront','financed','monthly'].includes(fee.timing))) {
    throw new RangeError('Invalid lender fee schedule');
  }
  const rate = baseRate - discount + margin;
  const feeBreakdown = [...fees, { name: 'Broker origination', amount: origination,
    timing: financeOrigination ? 'financed' : 'upfront' }];
  const sum = timing => feeBreakdown.filter(fee => fee.timing === timing).reduce((total, fee) => total + fee.amount, 0);
  const financedFees = sum('financed'), upfrontFees = sum('upfront'), monthlyFee = sum('monthly');
  const cash = scenarioCost({ amount, rate, months, balloon, financedFees, upfrontFees, monthlyFee });
  // Solve a single advance and level monthly outflows including a final balloon.
  const advance = amount - upfrontFees;
  const pv = j => {
    const factor = Math.exp(-months * Math.log1p(j));
    return cash.monthlyOutflow * (j ? -Math.expm1(-months * Math.log1p(j)) / j : months) + balloon * factor;
  };
  let lo = 0, hi = 1;
  while (pv(hi) > advance) hi *= 2;
  for (let step = 0; step < 80; step++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > advance) lo = mid;
    else hi = mid;
  }
  return { baseRate, rate, origination, discount, margin, feeBreakdown, financedFees, upfrontFees, monthlyFee,
    ...cash, borrowingCost: cash.totalPaid - amount,
    scenarioComparisonRate: pv(0) <= advance ? 0 : (lo + hi) * 600 };
}
