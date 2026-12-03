import { varsOf, nest } from '../tools/engine_core.mjs';
import jsonLogic from '../logic.mjs';

const documentTags = {
  dealer: ['application.sale_type', 'dealer'],
  dealer_sale: ['application.sale_type', 'dealer'],
  private_sale: ['application.sale_type', 'private'],
  low_doc: ['business.doc_level', 'low_doc'],
  easy_doc: ['business.doc_level', 'easy_doc'],
  mid_doc: ['business.doc_level', 'mid_doc'],
  full_doc: ['business.doc_level', 'full_doc'],
  casual: ['employment.type', 'casual'],
  visa_holder: ['applicant.residency_status', 'temporary_visa'],
  secured: ['application.security', 'secured'],
};

export function submissionStatus(document, flat, tier) {
  if (!document.requirement) return 'confirm_with_lender';
  const context = { ...flat, 'lender.tier': tier };
  const tags = (document.applies_to ?? []).map(tag => {
    const criterion = documentTags[tag];
    if (!criterion) return null;
    const [key, expected] = criterion;
    return context[key] == null ? null : context[key] === expected;
  });
  if (tags.length && tags.every(value => value === false)) return 'not_applicable';
  if (document.when) {
    // Include variables with defaults so missing data cannot silently resolve a submission requirement.
    const reads = varsOf(document.when).concat([...JSON.stringify(document.when).matchAll(/"var":\s*\[\s*"([^"]+)"/g)].map(match => match[1]));
    if (reads.some(key => context[key] == null)) return 'confirm_with_lender';
    if (!jsonLogic.apply(document.when, nest(context))) return 'not_applicable';
  }
  if (tags.length && !tags.includes(true)) return 'confirm_with_lender';
  if (document.requirement === 'on_request') return 'on_request';
  if (document.requirement === 'conditional' && !document.when) return 'confirm_with_lender';
  return 'required_for_submission';
}

export function pricingDecision(result, state) {
  if (state === 'needs_information' || state === 'outside_policy') return state;
  if (state === 'refer') return 'manual_review';
  if (result.pred?.mode === 'grid') return 'matched_rate_grid';
  if (result.pred?.mode === 'range') return 'published_range_only';
  return 'lender_quote_required';
}

// Scenario arithmetic. The caller supplies lender-approved endpoints and a
// validated conditional pricing percentile. No percentile is inferred here.
export function interpolateRate({ low, high, percentile }) {
  if (![low, high, percentile].every(Number.isFinite) || low < 0 || high < low ||
      percentile < 0 || percentile > 1) throw new RangeError('Invalid rate range or percentile');
  return low + (high - low) * percentile;
}

// Monthly reducing balance. Input rates are percentage points and costs are AUD.
export function scenarioCost({ amount, rate, months, balloon = 0, financedFees = 0, upfrontFees = 0, monthlyFee = 0 }) {
  const values = [amount, rate, balloon, financedFees, upfrontFees, monthlyFee];
  if (!values.every(value => Number.isFinite(value) && value >= 0) || amount <= upfrontFees ||
      !Number.isSafeInteger(months) || months < 1 || balloon > amount + financedFees) {
    throw new RangeError('Invalid loan cash flows');
  }
  const principal = amount + financedFees;
  const i = rate / 1200;
  const discount = Math.exp(-months * Math.log1p(i));
  const annuity = i ? -Math.expm1(-months * Math.log1p(i)) / i : months;
  const payment = (principal - balloon * discount) / annuity;
  return { payment, monthlyOutflow: payment + monthlyFee,
    totalPaid: upfrontFees + months * (payment + monthlyFee) + balloon };
}
