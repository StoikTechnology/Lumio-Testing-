/**
 * Web tests — run with `npm test` (pure Node, no browser).
 *
 * The assessment engines live only in the API (services/api/app/engine, tested by
 * the API suite incl. tests/unit/test_engine_behaviour.py and the frozen parity
 * fixtures). What stays in the browser, and is tested here: input validators (ABN /
 * ACN / VIN checksums, vehicle lookup), the screen index, the legal disclosure
 * wording, the wire format sent to the API, the "what's missing" list and the
 * formatting helpers.
 */
import assert from 'node:assert/strict';
import { isValidAbn, isValidAcn } from '../src/services/abnLookup';
import { isValidVin, searchVehicles, lookupVin } from '../src/services/vehicleData';
import { repaymentDisclosure, COMPARISON_RATE_WARNING } from '../src/data/legalDisclosures';
import { SCREENS, flowScreens, screenIndex, nextIndex } from '../src/constants/screens';
import { toWire } from '../src/integrations/wire';
import { missingFor, isAuMobile, landlineError, isUnderAge, MIDDLE_NAME_LABEL, UNDER_AGE_LABEL } from '../src/validations/screenRequirements';
import { validators } from '../src/validations/formValidations';
import { aud, fixed, fullName, getInitials, num, splitFullName } from '../src/utils/format';
import { ageOn, asDate, birthdayAt, longDate } from '../src/utils/dates';
import { retryPlan, backoffMs, MAX_ATTEMPTS, RETRY_MAX_MS } from '../src/hooks/estimateRetry';
import { ApiError, parseRetryAfter } from '../src/integrations/lumio/client';
import { whatIfFrom } from '../src/integrations/lumio/whatIf';
import type { JourneyState } from '../src/types/journey';
import { BUSINESS_HOUSE, COMPARISON_BENCHMARK, MATRIX_CATEGORIES, MIN_APPLICANT_AGE, PRICING_CONTROLS } from '../src/data/assessmentReference';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('  ✓', name); };
const atest = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log('  ✓', name); };

console.log('\nInput validators');
test('ABN / ACN checksums', () => {
  assert.ok(isValidAbn('51 824 753 556'));          // ATO's published example
  assert.ok(isValidAbn('10612345678') && isValidAbn('90709876540'));
  assert.ok(!isValidAbn('51 824 753 557'));
  assert.ok(isValidAcn('004 085 616') && isValidAcn('612345678'));
  assert.ok(!isValidAcn('004 085 617'));
});
await atest('VIN validation and sample vehicle search / VIN lookup', async () => {
  assert.ok(isValidVin('MR0FZ29G301234567')); assert.ok(!isValidVin('MR0FZ29G30123456O')); assert.ok(!isValidVin('ABC123'));
  const r = await searchVehicles('2023 hilux sr5');
  assert.ok(r.length && r.every(v => v.make === 'Toyota' && v.model === 'HiLux' && v.badge === 'SR5' && v.year === 2023));
  const v = await lookupVin('MR0FZ29G301234567');
  assert.ok(v.ok && v.vehicle.make && v.vin === 'MR0FZ29G301234567');
});
test('Australian mobile and employer landline', () => {
  assert.ok(isAuMobile('0412 345 678') && isAuMobile('+61412345678') && !isAuMobile('0731234567'));
  assert.equal(landlineError('(07) 3123 4567'), null);
  assert.match(String(landlineError('0412345678')), /not a mobile/);
});

console.log('\nScreens');
test('screen index and flow navigation', () => {
  assert.equal(SCREENS[screenIndex('summary')].id, 'summary');
  assert.equal(screenIndex('nope'), -1);
  const consumer = flowScreens('consumer').map(s => s.id);
  const business = flowScreens('business').map(s => s.id);
  assert.ok(consumer.includes('income') && !consumer.includes('financials'));
  assert.ok(business.includes('financials') && business.includes('directors'));
  const i = screenIndex('loanuse');
  assert.ok((nextIndex(i, 'consumer') ?? -1) > i);
});

console.log('\nLegal disclosures');
test('consumer disclosure carries the prescribed comparison-rate warning; business explains NCC exclusion', () => {
  const base = { amount: 35000, termMonths: 60, rate: 8.2, comp: 9.1, compBench: { amount: 30000, months: 60 }, lender: 'Firstmac', predicted: true, brokerage: 990, frequencyLabel: 'Weekly', repayment: 165, secured: true };
  const c = repaymentDisclosure({ ...base, business: false });
  assert.ok(c.sections.some(x => x.body.includes(COMPARISON_RATE_WARNING)));
  assert.ok(c.sections.some(x => /AFCA/.test(x.body)) && c.sections.some(x => /Australian Credit Licence/.test(x.body)));
  const b = repaymentDisclosure({ ...base, business: true });
  assert.ok(!b.sections.some(x => x.title === 'Comparison rate'));
  assert.ok(b.sections.some(x => /not regulated by the National Credit Code/.test(x.body)));
});
test('illustrative estimates are labelled as such', () => {
  const d = repaymentDisclosure({ business: false, amount: 20000, termMonths: 60, rate: 8.49, comp: 9.2, predicted: false, repayment: 95, frequencyLabel: 'Weekly' });
  assert.match(d.anika, /a sample rate/);
  assert.match(d.sections[0].body, /sample rate we use until Anika has enough information/);
});

console.log('\nWire format (what the API receives)');
test('dates, UI-only keys and files', () => {
  const w = toWire({
    dob: new Date(1990, 4, 3), at: new Date(Date.UTC(2026, 8, 30, 1, 2, 3)), consoleOpen: true, blocked: { screen: 3, at: 1 },
    nested: { n: Number.NaN, list: [1, undefined, 'x'] }, fn: () => 1,
  });
  assert.equal(w.dob, '1990-05-03');
  assert.equal(w.at, '2026-09-30T01:02:03.000Z');
  assert.ok(!('consoleOpen' in w) && !('blocked' in w) && !('fn' in w));
  assert.deepEqual(w.nested, { n: null, list: [1, null, 'x'] });
});

console.log("\nWhat's missing before Continue");
test('income and lenders rules', () => {
  assert.deepEqual(missingFor('income', { incomeTypes: [] }).map(m => m.label), ['Choose at least one type of income']);
  assert.equal(missingFor('income', { incomeTypes: ['wage'], incomeEntries: { wage: { amount: '95000', frequency: 'annually' } } }).length, 0);
  assert.deepEqual(missingFor('loandetails', {}).map(m => m.label), ['Choose a loan term']);
  assert.equal(missingFor('loandetails', { loanTerm: 60 }).length, 0);
  assert.deepEqual(missingFor('business', { business: {} }).map(m => m.label), [
    'Look up your ABN or enter your business details', 'Choose your business structure', 'Enter the business street address',
    'Choose the state the business is in', 'Enter the business postcode', 'Choose the industry the business is in',
  ]);
  const biz = { abn: '51824753556', entityName: 'Harbourline Pty Ltd', structure: 'company', address: '12 Wharf Street', state: 'QLD', postcode: '4008', industryCode: 'I' };
  assert.equal(missingFor('business', { business: biz }).length, 0);
  // manual entry (ABR down / not found) is enough to continue — the API verifies the ABN itself
  assert.equal(missingFor('business', { business: { ...biz, abn: '51 824 753 556', lookupSource: 'manual' } }).length, 0);
  assert.equal(missingFor('business', { business: { ...biz, abn: '51824753557' } }).length, 1, 'ABN checksum');
  assert.equal(missingFor('business', { business: { ...biz, entityName: '  ' } }).length, 1, 'entity name');
  assert.equal(missingFor('business', { business: { ...biz, structure: '' } }).length, 1, 'structure');
  assert.equal(missingFor('business', { business: { ...biz, address: ' ', postcode: '400' } }).length, 2, 'address (BZ-2)');
  assert.equal(missingFor('business', { business: { ...biz, industryCode: '' } }).length, 1, 'industry (BZ-2)');
  // Directors: someone, named, who's the applicant, and a company's shareholdings add up to 100%
  assert.deepEqual(missingFor('directors', { directors: [] }).map(m => m.label), ['Add each director, partner or owner of the business']);
  const dana = { id: 'a', name: 'Dana Walker', shareholding: 60, isApplicant: true };
  assert.deepEqual(missingFor('directors', { business: { structure: 'company' }, directors: [dana, { id: 'b', name: '', shareholding: null }] }).map(m => m.label),
    ['Person 2: enter their full legal name', 'Person 2: enter their shareholding, or 0 if none']);
  assert.deepEqual(missingFor('directors', { business: { structure: 'company' }, directors: [dana, { id: 'b', name: 'Mia Chen', shareholding: '30' }] }).map(m => m.label),
    ['Make the shareholdings add up to 100%']);
  assert.equal(missingFor('directors', { business: { structure: 'company' }, directors: [dana, { id: 'b', name: 'Mia Chen', shareholding: '40' }] }).length, 0);
  assert.deepEqual(missingFor('directors', { business: { structure: 'sole' }, directors: [{ ...dana, shareholding: null, isApplicant: false }] }).map(m => m.label), ['Choose which person is you']);
  assert.equal(missingFor('lenders', {}, null).length, 1, 'waits for the matches to load');
  assert.equal(missingFor('lenders', {}, { cards: [] }).length, 0, 'nothing to choose when no lender matches');
  assert.equal(missingFor('unknown-screen', {}).length, 0);
});
test('privacy marks the first declaration that is not ticked', () => {
  assert.equal(missingFor('privacy', { checkedConsents: [] })[0].target, '[data-req="consent-0"]');
  assert.equal(missingFor('privacy', { checkedConsents: [0, 2] })[0].target, '[data-req="consent-1"]');
  assert.equal(missingFor('privacy', { checkedConsents: [0, 1] })[0].target, '[data-req="consent-2"]');
  assert.equal(missingFor('privacy', { checkedConsents: [0, 1, 2] }).length, 0);
  assert.equal(missingFor('privacy', { flowOverride: 'director', checkedConsents: [0, 1, 2] })[0].target, '[data-req="consent-3"]');
});
test('material answers start unset and must be chosen (DS-7, PF-9)', () => {
  const p = missingFor('profile', { dependants: '' }).map(m => m.label);
  for (const l of ['Choose your residency status', 'Choose your relationship status', 'Choose how many dependants you have', 'Choose your living situation']) assert.ok(p.includes(l), l);
  assert.ok(!missingFor('profile', { dependants: 0 }).map(m => m.label).includes('Choose how many dependants you have'), '0 dependants is an answer');
  assert.deepEqual(missingFor('loandetails', { loanType: 'car', loanTerm: 60 }).map(m => m.target), ['[data-req="purchase-type"]', '[data-req="vehicle-found"]']);
  assert.equal(missingFor('loandetails', { loanType: 'car', loanTerm: 60, purchaseType: 'dealer', vehicleFound: false }).length, 0);
  assert.equal(missingFor('assets', {}).length, 1);
  assert.equal(missingFor('assets', { noAssets: true }).length, 0);
  assert.deepEqual(missingFor('assets', { noAssets: true, livingStatus: 'owner' }).map(m => m.target), ['[data-req="asset-realestate"]']);
  assert.equal(missingFor('assets', { livingStatus: 'mortgage', assets: { realestate: true }, assetsData: { realestate: { nextId: 2, items: { 1: { financeEnabled: true } } } } }).length, 0);
  assert.equal(missingFor('liabilities', {}).length, 1);
  assert.equal(missingFor('liabilities', { noLiabilities: true }).length, 0);
  assert.equal(missingFor('liabilities', { realEstateLinks: { 1: { lender: 'CBA', currentBalance: 1, monthlyRepayment: 1 } } }).length, 0);
  assert.deepEqual(missingFor('expenses', {}).map(m => m.label), ['Check your living expenses, then confirm them']);
  assert.deepEqual(missingFor('expenses', { livingStatus: 'rent---agent', rent: { sole: 'yes' }, expensesConfirmed: true }).map(m => m.label), ['Enter your rent']);
  assert.equal(missingFor('expenses', { livingStatus: 'rent---agent', rent: { sole: 'no', fullAmount: '900' }, expensesConfirmed: true }).length, 0);
});
test('Continue labels and field errors read as customer copy (no dashes or hyphens)', () => {
  const DASH = /[\u2010-\u2015\u2212]|\s-\s|[A-Za-z]-[A-Za-z]/;
  const profileState = {
    employmentTypes: ['full-time', 'self-employed'], relationshipStatus: 'married', loanType: 'personal', partnerSupport: true,
    liabilities: { creditcard: true, bnpl: true }, liabilitiesData: { creditcard: { items: { a: {}, b: {} } }, bnpl: { items: {} } },
    realEstateLinks: { h: {} }, incomeTypes: ['wage'],
  } as unknown as Parameters<typeof missingFor>[1];
  const labels = ['profile', 'income', 'assets', 'liabilities', 'expenses', 'privacy', 'loandetails', 'business', 'directors'].flatMap(id => missingFor(id, profileState).map(m => m.label));
  assert.ok(labels.includes('Enter your first name') && labels.includes("Full time job: enter your employer's name"));
  assert.ok(labels.includes('Credit card 2: enter the credit limit') && labels.includes('Buy now pay later: add the details, or turn this off'));
  assert.ok(labels.includes('Home loan: add the lender on the Assets screen'));
  const errors = [landlineError(''), landlineError('0412345678'), landlineError('123'),
    validators.required(''), validators.email(''), validators.email('x@'), validators.genericPhone(''), validators.genericPhone('12'),
    validators.password(''), validators.password('short'), validators.dob(''), validators.dob('1990-01-01'), validators.positiveNumber(''),
    validators.numberInRange('', 0, 11, 'month'), validators.numberInRange('x'), validators.numberInRange('-1', 0, undefined, 'amount'),
    validators.numberInRange('120', 0, 100, 'percentage')];
  assert.equal(validators.numberInRange('', 0, undefined, 'amount'), 'Enter an amount.');
  assert.equal(validators.numberInRange('120', 0, 100, 'percentage'), "The percentage can't be more than 100.");
  for (const t of [...labels, ...errors]) assert.ok(t && !DASH.test(t), `dash or hyphen in: ${t}`);
});

console.log('\nLive estimates: retries, rate limits, staff what-ifs');
test('back-off grows to a 30 s cap and stops after MAX_ATTEMPTS', () => {
  const down = new ApiError('offline', { status: 0 });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(backoffMs), [2000, 4000, 8000, 16000, 30000, 30000]);
  assert.equal(retryPlan(down, 0)?.delayMs, 2000);
  assert.equal(retryPlan(new ApiError('boom', { status: 503 }), 6)?.delayMs, RETRY_MAX_MS);
  assert.equal(retryPlan(down, MAX_ATTEMPTS), null, 'gives up until the next answer');
  assert.equal(retryPlan(new ApiError('bad', { status: 422 }), 0), null, 'a 4xx is not retried');
});
test('429 is "updating", honouring Retry-After', () => {
  assert.deepEqual(retryPlan(new ApiError('slow down', { status: 429, retryAfter: 7 }), 0), { delayMs: 7000, rateLimited: true });
  assert.deepEqual(retryPlan(new ApiError('slow down', { status: 429 }), 2), { delayMs: 8000, rateLimited: true });
  assert.equal(retryPlan(new ApiError('slow down', { status: 429, retryAfter: 0 }), 0)?.delayMs, 1000, 'never hammers');
  assert.equal(parseRetryAfter('12'), 12);
  assert.equal(parseRetryAfter(null), undefined);
  assert.ok((parseRetryAfter(new Date(Date.now() + 5000).toUTCString()) ?? 0) > 3);
});
test('staff what-ifs can say "bank not connected"', () => {
  const base = { bureauScore: null, bankConnected: false, bankConduct: 'clean', payslips: [] } as unknown as JourneyState;
  assert.deepEqual(whatIfFrom(base), {}, 'default: use the application data');
  assert.deepEqual(whatIfFrom({ ...base, bankWhatIf: true }), { bankConnected: false });
  assert.deepEqual(whatIfFrom({ ...base, bankWhatIf: true, bankConnected: true, bankConduct: 'gambling' }), { bankConnected: true, bankConduct: 'gambling' });
});

console.log('\nFormatting & shared reference data');
test('aud, fixed, num and dates', () => {
  assert.equal(aud(1234.5), '$1,235');
  assert.equal(aud(-50), '−$50');
  assert.equal(aud(null), '—');
  assert.equal(fixed(1.256), '1.26');
  assert.equal(fixed(undefined), '—');
  assert.equal(num('$12,345.60'), 12345.6);
  assert.equal(num('12k'), 12000);
  assert.equal(num('abc'), 0);
  const d = asDate('2026-09-17');
  assert.ok(d && d.getFullYear() === 2026 && d.getMonth() === 8 && d.getDate() === 17, 'date-only strings are local calendar dates');
});
test('middle name, or the "I don\'t have a middle name" tick (same cases as test_requirements_personal.py)', () => {
  assert.equal(MIDDLE_NAME_LABEL, "Enter your middle name, or tick I don't have a middle name");
  const labels = (st: Parameters<typeof missingFor>[1]) => missingFor('profile', st).map(m => m.label);
  assert.deepEqual(labels({}).slice(0, 3), ['Enter your first name', MIDDLE_NAME_LABEL, 'Enter your last name'], 'field order: first, middle, last');
  assert.ok(missingFor('profile', {}).some(m => m.target === '[data-req="middle-name"]'));
  assert.ok(!labels({ middleName: 'Mary' }).includes(MIDDLE_NAME_LABEL));
  assert.ok(!labels({ noMiddleName: true }).includes(MIDDLE_NAME_LABEL));
  assert.ok(labels({ middleName: '   ' }).includes(MIDDLE_NAME_LABEL), 'blank is not a middle name');
  assert.ok(labels({ noMiddleName: false }).includes(MIDDLE_NAME_LABEL));
  // Full name with the middle name; initials stay first + last; one box splits into first / middle / last.
  assert.equal(fullName('Jane', ' Mary ', 'Smith'), 'Jane Mary Smith');
  assert.equal(fullName('Jane', '', 'Smith'), 'Jane Smith');
  assert.equal(getInitials('Jane', 'Smith'), 'JS');
  assert.deepEqual(splitFullName('  Jane  Mary Ann Smith '), { firstName: 'Jane', middleName: 'Mary Ann', lastName: 'Smith' });
  assert.deepEqual(splitFullName('Chris Taylor'), { firstName: 'Chris', middleName: '', lastName: 'Taylor' });
  assert.deepEqual(splitFullName('Cher'), { firstName: 'Cher', middleName: '', lastName: '' });
});
test('under 18 blocks Your profile with a clear reason (same cases as test_requirements_personal.py)', () => {
  assert.equal(MIN_APPLICANT_AGE, 18);
  assert.equal(UNDER_AGE_LABEL, 'You need to be 18 or older to apply');
  const today = new Date(2026, 9, 19);
  const under = (dob: string) => missingFor('profile', { dob }, null, today).some(m => m.label === UNDER_AGE_LABEL && m.target === '[data-req="dob"]');
  assert.ok(under('2010-01-01'));
  assert.ok(under('2008-10-20'), 'the day before their 18th birthday');
  assert.ok(!under('2008-10-19'), '18 today');
  assert.ok(!under('1990-05-03'));
  assert.ok(isUnderAge(new Date(2010, 0, 1), today) && missingFor('profile', { dob: new Date(2010, 0, 1) }, null, today).some(m => m.label === UNDER_AGE_LABEL), 'a Date from the form works too');
  const noDob = missingFor('profile', {}, null, today).map(m => m.label);
  assert.ok(noDob.includes('Enter your date of birth') && !noDob.includes(UNDER_AGE_LABEL), "no date yet: ask for it, don't say they're under 18");
  assert.ok(!isUnderAge('not a date', today));
  assert.ok(isUnderAge('2008-02-29', new Date(2026, 1, 28)) && !isUnderAge('2008-02-29', new Date(2026, 2, 1)), 'born 29 February: 18 on 1 March');
  assert.equal(ageOn('2008-10-19', today), 18);
  assert.equal(longDate(birthdayAt('2010-01-01', 18)), '1 January 2028', 'the date they turn 18, for Anika');
});
test('assessment constants come from contracts/reference-data/assessment.json', () => {
  assert.equal(BUSINESS_HOUSE.minDscr, 1.25);
  assert.deepEqual(COMPARISON_BENCHMARK.personal, { amount: 30000, months: 60 });
  assert.ok(PRICING_CONTROLS.brokerage.min < PRICING_CONTROLS.brokerage.default && PRICING_CONTROLS.brokerage.default < PRICING_CONTROLS.brokerage.max);
  assert.equal(MATRIX_CATEGORIES[0], 'Loan & product');
});

console.log(`\n${passed} web tests passed\n`);
