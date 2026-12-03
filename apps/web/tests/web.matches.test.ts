/**
 * Web tests for Your matches and Anika's help (`npm test`, pure Node, no browser): repayments shown as
 * dollar figures, the comparison with today's lowest rate (API copy rendered as is), the what-if
 * changes applied to the journey answers, the application guide's steps from real state, and the
 * "choose and continue" hint text. The API decides every figure; these only check what the browser does with it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repaymentPair } from '../src/utils/format';
import { consolidateAll, patchFor } from '../src/components/anika/whatIfPatch';
import { guideSteps } from '../src/components/anika/applicationSteps';
import type { GuideFacts } from '../src/components/anika/applicationSteps';
import { ADVANCE_HINT, ADVANCE_KEY_HINT } from '../src/components/forms/choiceAdvance';
import type { CustomerWhatIf } from '../src/integrations/lumio/types';
import type { JourneyState } from '../src/types/journey';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('  ✓', name); };
const DASH = /[‐-―−]|\s-\s|[A-Za-z]-[A-Za-z]/;

console.log('\nRepayments');
test('repayments are dollar figures, weekly and monthly', () => {
  assert.equal(repaymentPair(106.2, 460.4), '$106 a week · $460 a month');
  assert.equal(repaymentPair(null, 460), '— a week · $460 a month');
});

console.log('\nWhat could help (no match)');
const whatIf = (over: Partial<CustomerWhatIf>): CustomerWhatIf => ({
  id: 'term', title: 'Choose a 7 year term', detail: 'A longer term lowers each repayment.', lenders: 2, screen: 'loandetails',
  consolidateDebts: false, patch: { loanAmount: null, deposit: null, loanTerm: null, jointApplicant: null }, ...over,
});
const state = {
  loanAmount: 120000, deposit: 10000, loanTerm: 60, jointApplicant: false,
  liabilitiesData: {
    creditcard: { nextId: 2, items: { 1: { currentBalance: '4,500', consolidate: false } } },
    personalloan: { nextId: 3, items: { 1: { currentBalance: '0' }, 2: { currentBalance: '12000' } } },
    homeloan: { nextId: 2, items: { 1: { currentBalance: '400000' } } },
  },
} as unknown as JourneyState;
test('a what-if changes only the answers the API names', () => {
  assert.deepEqual(patchFor(whatIf({ patch: { loanAmount: null, deposit: null, loanTerm: 84, jointApplicant: null } }), state), { loanTerm: 84 });
  assert.deepEqual(patchFor(whatIf({ id: 'deposit', patch: { loanAmount: null, deposit: 70000, loanTerm: null, jointApplicant: null } }), state), { deposit: 70000 });
  assert.deepEqual(patchFor(whatIf({ id: 'joint', patch: { loanAmount: null, deposit: null, loanTerm: null, jointApplicant: true } }), state), { jointApplicant: true });
});
test('paying out debts marks every debt with a balance, never the home loan', () => {
  const p = patchFor(whatIf({ id: 'consolidate', consolidateDebts: true, patch: { loanAmount: 45000, deposit: null, loanTerm: null, jointApplicant: null } }), state);
  assert.equal(p.loanAmount, 45000);
  const d = p.liabilitiesData ?? {};
  assert.equal(d.creditcard.items[1].consolidate, true);
  assert.equal(d.personalloan.items[2].consolidate, true);
  assert.equal(d.personalloan.items[1].consolidate, undefined, 'no balance, nothing to pay out');
  assert.equal(d.homeloan.items[1].consolidate, undefined);
  assert.equal(state.liabilitiesData.creditcard.items[1].consolidate, false, 'the old state is not changed');
  assert.deepEqual(consolidateAll({}), {});
});

console.log('\nYour application, step by step');
const facts = (over: Partial<GuideFacts>): GuideFacts => ({
  toldUs: false, submitted: false, lender: null, account: false, docsDone: false, docsTotal: 0, docsUploaded: 0, bankDone: false, ...over,
});
const states = (f: GuideFacts) => Object.fromEntries(guideSteps(f).map(s => [s.id, s.state]));
test('the timeline follows the client order', () => {
  assert.deepEqual(guideSteps(facts({})).map(s => s.title), [
    'Tell us about you', 'Your matches', 'Create account', 'Documents', 'Bank statements',
    'Our credit team reviews', 'Lender assessment', 'Approval and settlement',
  ]);
});
test('steps are marked from real state: done, one current, upcoming', () => {
  assert.equal(states(facts({})).about, 'current');
  const atMatches = states(facts({ toldUs: true }));
  assert.equal(atMatches.about, 'done'); assert.equal(atMatches.matches, 'current'); assert.equal(atMatches.account, 'upcoming');
  const sent = states(facts({ toldUs: true, submitted: true, lender: 'Wisr' }));
  assert.equal(sent.matches, 'done'); assert.equal(sent.account, 'current');
  const docs = guideSteps(facts({ toldUs: true, submitted: true, account: true, docsTotal: 3, docsUploaded: 2 }));
  assert.equal(docs.find(s => s.id === 'documents')?.state, 'current');
  assert.equal(docs.find(s => s.id === 'documents')?.detail, '2 of 3 uploaded');
  assert.equal(docs.find(s => s.id === 'matches')?.detail, null);
  const all = states(facts({ toldUs: true, submitted: true, account: true, docsDone: true, bankDone: false }));
  assert.equal(all.bank, 'upcoming', 'an optional step is never the current one');
  assert.equal(all.review, 'current');
  assert.equal(all.lender, 'upcoming'); assert.equal(all.settle, 'upcoming');
  for (const f of [facts({}), facts({ toldUs: true, submitted: true, account: true, docsDone: true })]) {
    assert.equal(guideSteps(f).filter(s => s.state === 'current').length, 1);
  }
});
test('the guide never promises: "usually", no dashes, no approval promise', () => {
  for (const s of guideSteps(facts({}))) {
    assert.ok(!DASH.test(s.what) && !DASH.test(s.title), s.what);
    assert.ok(!/guarantee|will be approved|pre.?approved/i.test(s.what), s.what);
  }
  assert.match(guideSteps(facts({})).find(s => s.id === 'review')?.what ?? '', /usually/);
});

console.log('\nChoose and continue');
test('the double click hint is a tooltip and a screen reader description', () => {
  assert.equal(ADVANCE_HINT, 'Double click to choose and continue');
  assert.match(ADVANCE_KEY_HINT, /Enter/);
});
test('multi select cards never advance; single choice cards and lender offers do', () => {
  const card = readFileSync(new URL('../src/components/forms/ChoiceCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /useChoiceAdvance\(!multiple && advance && !disabled\)/);
  const offer = readFileSync(new URL('../src/components/ui/LenderOffer.tsx', import.meta.url), 'utf8');
  assert.match(offer, /onDoubleClick=/);
  for (const f of ['../src/screens/ProductScreen.tsx', '../src/screens/LoanUseScreen.tsx']) {
    assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /advance\?\.\(/, f);
  }
});

console.log(`\n${passed} passed\n`);
