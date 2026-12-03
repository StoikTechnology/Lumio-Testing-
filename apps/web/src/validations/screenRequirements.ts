/**
 * MANDATORY INFORMATION PER SCREEN
 * next() in AppContext refuses to move on while any item here is missing and
 * the floating action bar lists what's needed. Each item can name a `target`
 * (CSS selector) so tapping it scrolls to the field. The API enforces the same
 * rules on save (services/api/app/validation/requirements.py) — this copy only
 * tells the customer what's missing before they press Continue.
 */
import { num } from '../utils/format';
import { isValidAbn } from '../services/abnLookup';
import { INCOME_TYPES } from '../data/incomeTypes';
import { isAssetProduct } from '../data/products';
import { MIN_APPLICANT_AGE } from '../data/assessmentReference';
import { ageOn } from '../utils/dates';
import type { Employment, IncomeEntry, JourneyState, NumLike } from '../types/journey';
import type { CustomerAssessment } from '../integrations/lumio/types';

/** Recursively optional — the rules accept partial / wire-format journey state. */
type DeepPartial<T> = T extends Date
  ? T
  : T extends readonly (infer U)[]
    ? DeepPartial<U>[]
    : T extends object
      ? { [K in keyof T as string extends K ? K : never]: DeepPartial<T[K]> } & { [K in keyof T as string extends K ? never : K]?: DeepPartial<T[K]> }
      : T;
/** Any subset of the journey state (form values as typed, or wire JSON). */
export type RuleState = DeepPartial<JourneyState>;
/** The part of the assessment the rules read (your matches). */
type MatchesView = Pick<CustomerAssessment, 'cards'>;

/** One mandatory item still missing on a screen; `target` is a CSS selector to scroll to. */
export interface MissingItem {
  label: string;
  target?: string;
}
type ScreenRule = (state: RuleState, assessment: MatchesView | null | undefined, today: Date) => MissingItem[];
/** The fields a liability item card collects (items are loosely typed in JourneyState). */
interface LiabilityItemView {
  lender?: string;
  cardLimit?: NumLike;
  currentBalance?: NumLike;
  monthlyRepayments?: NumLike;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const digits = (v: unknown): string => String(v || '').replace(/\D/g, '');

/** Australian mobile: 04xxxxxxxx (stored as 9 digits after +61, or 10 with leading 0). */
export function isAuMobile(v: unknown): boolean {
  const d = digits(v);
  return /^4\d{8}$/.test(d) || /^04\d{8}$/.test(d) || /^614\d{8}$/.test(d);
}
/** Business landline: (02)/(03)/(07)/(08) xxxx xxxx, or 13xx xx / 1300 / 1800. Not a mobile. */
export function isAuLandline(v: unknown): boolean {
  const d = digits(v);
  return /^0[2378]\d{8}$/.test(d) || /^1[38]00\d{6}$/.test(d) || /^13\d{4}$/.test(d);
}
export function landlineError(v: unknown): string | null {
  const d = digits(v);
  if (!d) return "Enter your employer's phone number.";
  if (/^0?4\d{8}$/.test(d)) return "Enter your employer's landline, not a mobile number.";
  return isAuLandline(v) ? null : 'Enter a landline with the area code, for example (07) 3123 4567, or a 1300, 1800 or 13 number.';
}

/** A choice that has been made (0 and false count; '', null and undefined don't). */
const answered = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

const COUPLE_STATUSES: readonly (string | undefined)[] = ['married', 'defacto'];
const ASSET_LOAN_TYPES: readonly (string | undefined)[] = ['car', 'caravan', 'motorbike', 'motorhome'];
const EMPLOYED = ['full-time', 'part-time', 'casual', 'contract'];
const EMP_LABEL: Record<string, string> = { 'full-time': 'Full time job', 'part-time': 'Part time job', casual: 'Casual job', contract: 'Contract job', 'self-employed': 'Self employed' };

/** Applicants (and directors and joint applicants) must be 18 or older on `today`. */
export const UNDER_AGE_LABEL = `You need to be ${MIN_APPLICANT_AGE} or older to apply`;
export const MIDDLE_NAME_LABEL = "Enter your middle name, or tick I don't have a middle name";

/** True when the date of birth is known and they're under the minimum age on `today`. */
export function isUnderAge(dob: unknown, today: Date = new Date()): boolean {
  const age = ageOn(dob, today);
  return age !== null && age < MIN_APPLICANT_AGE;
}

function profile(state: RuleState, _a: MatchesView | null | undefined, today: Date): MissingItem[] {
  const out: MissingItem[] = [];
  const need = (ok: unknown, label: string, target: string) => { if (!ok) out.push({ label, target }); };
  need(state.firstName?.trim(), 'Enter your first name', 'input[placeholder="First name"]');
  // A middle name matches their ID and credit file; not everyone has one (then they tick the box).
  need(state.middleName?.trim() || state.noMiddleName === true, MIDDLE_NAME_LABEL, '[data-req="middle-name"]');
  need(state.lastName?.trim(), 'Enter your last name', 'input[placeholder="Last name"]');
  need(state.dob, 'Enter your date of birth', '[data-req="dob"]');
  need(!state.dob || !isUnderAge(state.dob, today), UNDER_AGE_LABEL, '[data-req="dob"]');
  need(isAuMobile(state.mobile), 'Enter a mobile number starting with 04', '#profile-mobile');
  need(EMAIL_RE.test(state.email || ''), 'Enter your email address', 'input[type="email"]');
  // Material answers start unset and must be chosen (DS-7).
  need(state.residency, 'Choose your residency status', '[data-req="residency"]');
  need(state.relationshipStatus, 'Choose your relationship status', '[data-req="relationship"]');
  need(answered(state.dependants), 'Choose how many dependants you have', '[data-req="dependants"]');
  need((state.addresses?.[0]?.address || '').trim().length > 5, 'Enter your home address', '.places-field input');
  need(state.livingStatus, 'Choose your living situation', '[data-req="living"]');
  const types = (state.employmentTypes || []).filter(Boolean);
  need(types.length, 'Choose your employment type', '.emp-type-grid, [data-req="employment"]');
  types.filter(t => EMPLOYED.includes(t)).forEach(t => {
    const e: Partial<Employment> = state.empHistory?.[t]?.[0] || {};
    need(e.employer?.trim(), `${EMP_LABEL[t]}: enter your employer's name`, `[data-req="employer-${t}"]`);
    need(!landlineError(e.phone), `${EMP_LABEL[t]}: enter your employer's landline`, `#employer-phone-${t}`);
  });
  // Couples: personal loans ask about a partner's income; asset loans may add a joint applicant
  const couple = COUPLE_STATUSES.includes(state.relationshipStatus);
  const personalUse = state.loanUse !== 'business' && !state.flowOverride;
  const asset = ASSET_LOAN_TYPES.includes(state.loanType);
  if (couple && personalUse && !asset) {
    need(state.partnerSupport === true || state.partnerSupport === false, "Tell us if your partner's income helps with living expenses", '[data-req="partner"]');
    if (state.partnerSupport) {
      const pt: NonNullable<RuleState['partner']> = state.partner || {};
      need(pt.firstName?.trim() && pt.lastName?.trim(), "Enter your partner's full name", '#pt-first');
      need(isAuMobile(pt.mobile), "Enter your partner's mobile number", '#pt-mobile');
      need(EMAIL_RE.test(pt.email || ''), "Enter your partner's email address", '#pt-email');
      need(num(pt.income) > 0 && pt.frequency, "Enter your partner's income and how often they're paid", '#pt-income');
    }
  }
  if (couple && personalUse && asset && state.jointApplicant) {
    const j: NonNullable<RuleState['joint']> = state.joint || {};
    need((j.name?.trim().split(/\s+/).length ?? 0) >= 2, "Enter your joint applicant's full name", '#jt-name');
    need(isAuMobile(j.mobile), "Enter your joint applicant's mobile number", '#jt-mobile');
    need(EMAIL_RE.test(j.email || ''), "Enter your joint applicant's email address", '#jt-email');
    need(j.sameAddress, 'Confirm you live together and are married or in a de facto relationship', '.jt-confirm');
    need(j.token, 'Send your joint applicant their secure link', '.jt-cta');
  }
  if (types.includes('self-employed')) {
    const e: Partial<Employment> = state.empHistory?.['self-employed']?.[0] || {};
    need(e.employer?.trim(), 'Self employed: enter your business name or ABN', '[data-req="employer-self-employed"]');
  }
  return out;
}

function income(state: RuleState): MissingItem[] {
  const types = state.incomeTypes || [];
  if (!types.length) return [{ label: 'Choose at least one type of income', target: '[data-req="income-types"]' }];
  const out: MissingItem[] = [];
  types.forEach(t => {
    const e: Partial<IncomeEntry> = state.incomeEntries?.[t] || {};
    const name = INCOME_TYPES.find(x => x.id === t)?.label ?? t;
    if (!(num(e.amount) > 0)) out.push({ label: `${name}: enter the amount`, target: `[data-req="income-${t}"]` });
    if (!e.frequency) out.push({ label: `${name}: choose how often you get it`, target: `[data-req="income-${t}"]` });
  });
  return out;
}

const LIAB_NAME: Record<string, string> = { creditcard: 'Credit card', personalloan: 'Personal loan', vehicle: 'Vehicle loan', bnpl: 'Buy now pay later', other: 'Other debt' };
function liabilities(state: RuleState): MissingItem[] {
  const out: MissingItem[] = [];
  // Something chosen, a home loan carried over from Assets, or "I don't have any debts" (PF-9).
  const any = Object.values(state.liabilities || {}).some(Boolean) || Object.keys(state.realEstateLinks || {}).length > 0;
  if (!any && !state.noLiabilities) out.push({ label: "Choose the debts you have, or tell us you don't have any", target: '[data-req="liabilities"]' });
  Object.entries(state.liabilitiesData || {}).forEach(([type, data]) => {
    if (type === 'homeloan' || !state.liabilities?.[type]) return;
    const items = Object.entries(data.items || {});
    if (!items.length) out.push({ label: `${LIAB_NAME[type] ?? type}: add the details, or turn this off`, target: `[data-req="liab-${type}"]` });
    items.forEach(([id, raw], i) => {
      const it = raw as LiabilityItemView;
      const name = `${LIAB_NAME[type] ?? type}${items.length > 1 ? ` ${i + 1}` : ''}`;
      const t = `[data-req="liab-${type}-${id}"]`;
      if (!it.lender?.trim()) out.push({ label: `${name}: enter the lender`, target: t });
      if (type === 'creditcard') {
        if (!(num(it.cardLimit) > 0)) out.push({ label: `${name}: enter the credit limit`, target: t });
        if (it.currentBalance === undefined || it.currentBalance === '') out.push({ label: `${name}: enter the balance`, target: t });
      } else {
        if (it.currentBalance === undefined || it.currentBalance === '') out.push({ label: `${name}: enter the balance owing`, target: t });
        if (!(num(it.monthlyRepayments) > 0)) out.push({ label: `${name}: enter the monthly repayment`, target: t });
      }
    });
  });
  Object.entries(state.realEstateLinks || {}).forEach(([id, l]) => {
    const t = `[data-req="liab-homeloan-${id}"]`;
    if (!l.lender?.trim()) out.push({ label: 'Home loan: add the lender on the Assets screen', target: t });
    if (!(num(l.currentBalance) > 0)) out.push({ label: 'Home loan: add the balance on the Assets screen', target: t });
    if (!(num(l.monthlyRepayment) > 0)) out.push({ label: 'Home loan: add the monthly repayment on the Assets screen', target: t });
  });
  return out;
}

function lenders(state: RuleState, a?: MatchesView | null): MissingItem[] {
  if (!a) return [{ label: 'Wait a moment while Anika finds your matches', target: '.lo-grid, .lenders-loading' }];
  if (!a.cards?.length) return [];
  return state.selectedLender && a.cards.some(c => c.id === state.selectedLender) ? [] : [{ label: 'Choose one of your top matches', target: '.lo-grid' }];
}

function privacy(state: RuleState): MissingItem[] {
  const n = state.flowOverride === 'director' ? 4 : 3;           // director / joint portals add one declaration
  // Point at the first declaration that isn't ticked yet (PrivacyScreen gives each one data-req="consent-N").
  const first = Array.from({ length: n }, (_, i) => i).find(i => !(state.checkedConsents || []).includes(i));
  return first === undefined ? [] : [{ label: 'Tick each declaration to give your consent', target: `[data-req="consent-${first}"]` }];
}

function loandetails(state: RuleState): MissingItem[] {
  const out: MissingItem[] = [];
  if (isAssetProduct(state.loanType)) {
    if (!state.purchaseType) out.push({ label: "Choose where you're buying from", target: '[data-req="purchase-type"]' });
    if (state.vehicleFound !== true && state.vehicleFound !== false) out.push({ label: "Tell us if you've found what you're buying", target: '[data-req="vehicle-found"]' });
  }
  if (!state.loanTerm) out.push({ label: 'Choose a loan term', target: '[data-req="loan-term"]' });
  return out;
}

const HOMEOWNER: readonly (string | undefined)[] = ['mortgage', 'owner'];
/** Something chosen on the Assets screen, or "I don't have any" (PF-9); a home owner adds the home (and its mortgage). */
function assets(state: RuleState): MissingItem[] {
  const out: MissingItem[] = [];
  const any = Object.values(state.assets || {}).some(Boolean);
  if (!any && !state.noAssets) out.push({ label: "Choose the assets you own, or tell us you don't have any", target: '[data-req="assets"]' });
  if (HOMEOWNER.includes(state.livingStatus) && !state.assets?.realestate) {
    out.push({ label: 'You own your home: add it under Property', target: '[data-req="asset-realestate"]' });
  } else if (state.livingStatus === 'mortgage' && !Object.values(state.assetsData?.realestate?.items || {}).some(it => it?.financeEnabled)) {
    out.push({ label: 'You have a mortgage: turn on the loan option for your home', target: '[data-req="asset-realestate"]' });
  }
  return out;
}

const RENTER: readonly (string | undefined)[] = ['rent---agent', 'rent---private'];
/** Living expenses are confirmed by the customer (Anika's figures are only a suggestion, DS-7); renters give their rent. */
function expenses(state: RuleState): MissingItem[] {
  const out: MissingItem[] = [];
  if (RENTER.includes(state.livingStatus)) {
    const r: NonNullable<RuleState['rent']> = state.rent || {};
    if (r.sole !== 'yes' && r.sole !== 'no') out.push({ label: "Tell us if you're the only person on the lease", target: '[data-req="rent"]' });
    else if (!(num(r.sole === 'yes' ? r.amount : r.fullAmount) > 0)) out.push({ label: 'Enter your rent', target: '[data-req="rent"]' });
  }
  if (!state.expensesConfirmed) out.push({ label: 'Check your living expenses, then confirm them', target: '[data-req="expenses-confirm"]' });
  return out;
}

const AU_STATES: readonly (string | undefined)[] = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
const SHARE_STRUCTURES: readonly (string | undefined)[] = ['company', 'trust'];   // a company, or the company that acts as trustee

/** A checksum-valid ABN and the legal entity name (looked up or entered manually; the API verifies the ABN
 * on the ABR itself), the structure, the business address and the industry (BZ-2). Same rule as requirements.py `business`. */
function business(state: RuleState): MissingItem[] {
  const b = state.business || {};
  const out: MissingItem[] = [];
  const need = (ok: unknown, label: string, target: string) => { if (!ok) out.push({ label, target }); };
  need(isValidAbn(b.abn) && b.entityName?.trim(), 'Look up your ABN or enter your business details', '#abn, [data-req="abn"]');
  need(b.structure, 'Choose your business structure', '[data-req="structure"]');
  need(b.address?.trim(), 'Enter the business street address', '#bizaddr');
  need(AU_STATES.includes(b.state), 'Choose the state the business is in', '#bizstate');
  need(/^\d{4}$/.test(String(b.postcode ?? '')), 'Enter the business postcode', '#bizpc');
  need(b.industryCode, 'Choose the industry the business is in', '#industry');
  return out;
}

/** Everyone who owns or runs the business, each with a name; who the applicant is; and for a company (or a
 * trustee company) each person's shareholding, adding up to 100%. Same rule as requirements.py `directors`. */
function directors(state: RuleState): MissingItem[] {
  const people = (state.directors || []).filter(d => d && typeof d === 'object');
  if (!people.length) return [{ label: 'Add each director, partner or owner of the business', target: '.dr-add' }];
  const out: MissingItem[] = [];
  const shares = SHARE_STRUCTURES.includes(state.business?.structure);
  let allShares = true;
  people.forEach((d, i) => {
    const name = typeof d.name === 'string' ? d.name.trim() : '';
    const who = name || `Person ${i + 1}`;
    if (!name) out.push({ label: `${who}: enter their full legal name`, target: `#dr-name-${d.id}` });
    if (shares && (d.shareholding === undefined || d.shareholding === null || d.shareholding === '')) {
      allShares = false;
      out.push({ label: `${who}: enter their shareholding, or 0 if none`, target: `#dr-share-${d.id}` });
    }
  });
  if (!people.some(d => d.isApplicant)) out.push({ label: 'Choose which person is you', target: '.dr-me' });
  if (shares && allShares && Math.abs(people.reduce((t, d) => t + num(d.shareholding), 0) - 100) > 0.001) {
    out.push({ label: 'Make the shareholdings add up to 100%', target: '.dr-share-total' });
  }
  return out;
}

const RULES: Record<string, ScreenRule> = { loandetails, business, directors, profile, income, assets, liabilities, expenses, lenders, privacy };

/**
 * Missing mandatory items for a screen id ([] when complete). `today` is the customer's local date
 * (the age rule); the API checks with the latest date anywhere, so it never blocks what passes here.
 */
export function missingFor(screenId: string | undefined, state: RuleState, assessment?: MatchesView | null, today: Date = new Date()): MissingItem[] {
  const rule = screenId === undefined ? undefined : RULES[screenId];
  return rule ? rule(state, assessment, today) : [];
}
