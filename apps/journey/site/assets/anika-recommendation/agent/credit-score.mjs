const clamp = n => Math.max(0, Math.min(1, n));
const nonnegative = n => Number.isFinite(n) && n >= 0;
const bureauScore = n => Number.isInteger(n) && n >= 0 && n <= 1200;
const sum = xs => xs.reduce((a, b) => a + b, 0);

export const scorecardVersion = 'anika-expert-v1';
export const gradeBands = [
  [95,'AAA'], [92,'AA+'], [89,'AA'], [86,'AA-'], [83,'A+'], [80,'A'], [77,'A-'],
  [74,'BBB+'], [71,'BBB'], [68,'BBB-'], [65,'BB+'], [62,'BB'], [59,'BB-'],
  [55,'B+'], [51,'B'], [47,'B-'], [40,'CCC'], [32,'CC'], [0,'C'],
];

export function assessCreditProfile(facts, { regime, secured, securityValue, structureReview = false }) {
  const g = key => facts[key];
  const business = regime === 'commercial';
  // Only feed verified, model-identified scores for the same person. For a
  // business case use the assessed director/guarantor, never a company score.
  const scores = business
    ? [g('anika.director_equifax'), g('anika.director_experian')]
    : [g('credit.equifax_comprehensive'), g('credit.experian_score')];
  const observed = scores.filter(bureauScore);
  const mismatch = observed.length === 2 && Math.abs(scores[0] - scores[1]) >= 240;
  const bureau = observed.length ? sum(observed) / observed.length / 1200 : null;
  const rhi = g('credit.max_rhi_12m'), defaults = g('credit.unpaid_default_count');
  const enquiries = g('credit.enquiries_6m');
  const ccr = [rhi, defaults, enquiries].every(nonnegative)
    ? clamp(1 - .12 * Math.min(rhi, 7) - .25 * Math.min(defaults, 2) - .05 * Math.max(0, enquiries - 2))
    : null;
  const dishonours = g('bank.dishonours_90d'), advances = g('bank.salary_advance_90d');
  const statementMonths = g('anika.bank_statement_months');
  const banking = statementMonths >= 3 && nonnegative(dishonours) && typeof advances === 'boolean'
    ? clamp(1 - .12 * dishonours - .08 * Number(advances)) : null;
  const income = g('anika.verified_monthly_income');
  const commitments = g('anika.verified_monthly_commitments');
  const finances = income > 0 && nonnegative(commitments) ? clamp((1 - commitments / income) / .7) : null;
  const tenure = business ? g('business.trading_months') : g('employment.months_in_role');
  const verifiedIncomeMonths = g('anika.income_evidence_months');
  const employmentType = business ? null : g('employment.type');
  const typeTenure = business ? 24 : ({casual:12, self_employed:12, contract:12})[employmentType] ?? 6;
  const status = g('anika.employment_status');
  const incomeType = g('anika.income_type');
  const evidenceTarget = ['variable', 'business'].includes(incomeType) ? 12 : 6;
  const tenureFactor = nonnegative(tenure) && (business || employmentType) ? clamp(tenure / typeTenure) : null;
  const incomeFactor = incomeType && nonnegative(verifiedIncomeMonths) ? clamp(verifiedIncomeMonths / evidenceTarget) : null;
  const stabilityBase = incomeFactor !== null && (tenureFactor !== null || incomeType === 'pension_or_other_recurring')
    ? (incomeType === 'pension_or_other_recurring' ? incomeFactor : .5 * tenureFactor + .5 * incomeFactor) : null;

  const stability = stabilityBase !== null && (business || status)
    ? stabilityBase * (!business && status === 'probation' ? .8 : 1) : null;

  const components = [
    ['bureau',35,bureau], ['creditConduct',15,ccr], ['bankConduct',20,banking],
    ['financialPosition',20,finances], ['incomeStability',10,stability],
  ].map(([key, weight, value]) => ({ key, weight, value, points: value === null ? null : weight * value }));
  const coveredWeight = sum(components.filter(c => c.value !== null).map(c => c.weight));
  const creditScore = observed.length && coveredWeight >= 75
    ? Math.round(1200 * sum(components.map(c => c.points ?? 0)) / coveredWeight) : null;
  const activeDefault = g('anika.confirmed_active_default') === true;
  const stressed = g('anika.stressed_monthly_repayment');
  const headroom = finances !== null && nonnegative(stressed) ? (income - commitments - stressed) / income : null;
  const exposure = g('application.net_amount_financed');
  const lvr = secured && securityValue > 0 && exposure > 0 ? exposure / securityValue : null;
  const residency = g('applicant.residency_status');
  const temporaryVisa = residency === 'temporary_visa';
  const issues = [];
  if (creditScore === null || coveredWeight < 100 || observed.length < 2) issues.push('INCOMPLETE_SCORE_EVIDENCE');
  if (mismatch) issues.push('BUREAU_DISAGREEMENT');
  if (headroom === null) issues.push('MISSING_STRESSED_AFFORDABILITY');
  if (secured && lvr === null) issues.push('MISSING_FINANCED_LVR');
  if (!business && ['between_roles','not_employed'].includes(status) && incomeType !== 'pension_or_other_recurring') {
    issues.push('VERIFY_INCOME_CONTINUITY');
  }
  if (structureReview) issues.push('STRUCTURE_REVIEW');
  if (!business && (!residency || (temporaryVisa &&
      (!g('applicant.visa_subclass') || !Number.isFinite(g('applicant.months_to_visa_expiry_at_maturity')))))) {
    issues.push('VERIFY_RESIDENCY_OR_VISA');
  }
  if (!business && temporaryVisa && g('applicant.months_to_visa_expiry_at_maturity') < 0) issues.push('VISA_EXPIRES_BEFORE_MATURITY_REVIEW_LENDER_POLICY');
  if (headroom !== null && headroom < 0) issues.push('NEGATIVE_STRESSED_HEADROOM');
  const severity = headroom === null ? null : clamp(headroom / .25);
  const applicationIndex = creditScore !== null && severity !== null && (!secured || lvr !== null)
    ? 100 * (secured
      ? .55 * creditScore / 1200 + .30 * severity + .15 * clamp((1.15 - lvr) / .55)
      : .65 * creditScore / 1200 + .35 * severity)
    : null;
  const grade = activeDefault ? 'D' : issues.length || applicationIndex === null
    ? null : gradeBands.find(([min]) => applicationIndex >= min)?.[1] ?? null;
  return {
    version: scorecardVersion, calibration: 'uncalibrated_expert_scorecard',
    credit: { score: creditScore, scale: 1200, status: creditScore === null ? 'insufficient_evidence'
      : coveredWeight < 100 || observed.length < 2 || mismatch ? 'provisional' : 'complete_inputs',
      coveredWeight, bureauCount: observed.length, components },
    application: { grade, index: applicationIndex, status: activeDefault ? 'confirmed_active_default'
      : grade ? 'indicative' : 'review', issues, stressedHeadroomPct: headroom === null ? null : headroom * 100,
      financedLvrPct: lvr === null ? null : lvr * 100,
      residentialStatus: residency ?? null, livingArrangement: g('applicant.living_situation') ?? null,
      approvalProbability: null },
  };
}
