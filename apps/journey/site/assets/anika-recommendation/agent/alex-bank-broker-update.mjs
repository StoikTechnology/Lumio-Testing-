const source = 'User-supplied Alex.Bank broker update, undated';
const and = (...values) => values.includes(false) ? false : values.every(v => v === true) ? true : null;
const or = (...values) => values.includes(true) ? true : values.every(v => v === false) ? false : null;
const atLeast = (value, limit) => Number.isFinite(value) ? value >= limit : null;
const is = (value, expected) => value == null ? null : value === expected;

export function alexBankBrokerUpdate(productId, facts) {
  const secured = productId === 'alex_secured_pl';
  const get = key => facts[key];
  const living = get('applicant.living_situation');
  const homeowner = living == null ? null : ['mortgage','own_outright'].includes(living);
  const type = get('employment.type');
  const tenure = type == null ? null : ['payg_full_time','payg_part_time'].includes(type)
    ? atLeast(get('employment.months_in_role'), 6)
    : type === 'self_employed' ? is(get('alex.full_financial_year_trading'), true) : false;
  const score = get('credit.equifax_comprehensive');
  const criteria = [
    { name: 'Residence', met: secured ? or(homeowner, is(living,'renting')) : homeowner },
    { name: 'Employment or trading history', met: tenure },
    { name: 'Financial facility RHI or comprehensive score',
      met: or(atLeast(get('alex.financial_facility_rhi_months'),3), atLeast(score,800)) },
    { name: 'Outside restricted borrower category', met: is(get('alex.restricted_borrower'),false) },
    { name: 'No current arrears on CCR', met: is(get('credit.current_arrears'),false) },
  ];
  if (!secured) criteria.push(
    { name: 'Comprehensive score of at least 750', met: atLeast(score,750) },
    { name: 'Property owned outright or 12 months mortgage servicing',
      met: or(is(living,'own_outright'),atLeast(get('alex.mortgage_servicing_months'),12)) },
  );
  const waiver = and(...criteria.map(c => c.met));
  const first = get('lender.first_time_borrower');
  const amount = get('application.loan_amount');
  const cap = secured ? 50000 : 25000;
  const conflicts = [], referrals = [];
  const flag = (target, code, text) => target.push({code,text,evidence:[{title:source}]});
  if (amount > cap && first === true) flag(conflicts,'ALEX_FIRST_TIME_LIMIT','Requested amount exceeds the stated first-time limit of $'+cap);
  if (amount > cap && first == null) flag(referrals,'ALEX_CONFIRM_FIRST_TIME','Confirm Alex.Bank first-time status and its definition before applying the higher cap.');
  if (secured) {
    const age = get('asset.age_at_end_years');
    const lvr = get('asset.lvr_pct');
    const negative = get('application.negative_equity_amount');
    if (age > 15) flag(conflicts,'ALEX_AGE_AT_MATURITY','Security exceeds 15 years at loan maturity.');
    if (lvr > 120) flag(conflicts,'ALEX_LVR_CAP','Indicative LVR exceeds 120%.');
    if (negative > 5000) flag(conflicts,'ALEX_NEGATIVE_EQUITY_CAP','Negative equity exceeds $5,000.');
    if (!Number.isFinite(age) || !Number.isFinite(lvr) || !get('application.sale_type')) {
      flag(referrals,'ALEX_VERIFY_SECURITY_INPUTS','Confirm security age at maturity, LVR and dealership channel.');
    }
    if (negative > 0 && lvr == null) flag(referrals,'ALEX_NEGATIVE_EQUITY_LVR','Confirm LVR including negative equity.');
    if (['caravan','camper_trailer','motorhome'].includes(get('asset.type'))) {
      flag(referrals,'ALEX_VERIFY_CARAVAN_SCOPE','Confirm caravan or motorhome eligibility with Alex.Bank against its published target market.');
    }
  }
  return {source,firstTimeCap:cap,conflicts,referrals,
    bankStatements:{status:waiver === true ? 'waiver_candidate' : waiver === false ? 'waiver_not_met' : 'verify_criteria',criteria}};
}
