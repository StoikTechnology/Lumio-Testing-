/**
 * Pure formatting helpers (no credit logic — every figure comes from the Lumio API).
 */
import type { NumLike } from '../types/journey';

/** Parse "$12,345.60", "12k", 12345 → number (0 when blank/invalid). Form input parsing only. */
export function num(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).trim().toLowerCase().replace(/[$,\s]/g, '');
  const k = s.endsWith('k');
  const n = parseFloat(k ? s.slice(0, -1) : s);
  if (!Number.isFinite(n)) return 0;
  return k ? n * 1000 : n;
}

/** Whole dollars, en-AU: 1234.5 → "$1,235", −50 → "−$50"; a missing figure shows as "—". */
export const aud = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : (n < 0 ? '−$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-AU');

/** `n.toFixed(dp)` for a figure that may be missing ("—"). */
export const fixed = (n: number | null | undefined, dp = 2): string =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toFixed(dp);

export function fmt(n: NumLike): string {
  return '$' + Math.round(Number(n)).toLocaleString();
}

export interface RepaymentFrequency {
  label: string;
  suffix: string;
  periodsPerYear: number;
}
export type RepaymentFrequencyId = 'weekly' | 'fortnightly' | 'monthly';

export const REPAYMENT_FREQUENCIES: Record<RepaymentFrequencyId, RepaymentFrequency> = {
  weekly: {
    label: 'Weekly',
    suffix: 'week',
    periodsPerYear: 52,
  },
  fortnightly: {
    label: 'Fortnightly',
    suffix: 'fortnight',
    periodsPerYear: 26,
  },
  monthly: {
    label: 'Monthly',
    suffix: 'month',
    periodsPerYear: 12,
  },
};

/** "Jane Mary Smith": first, middle (when there is one) and last name, as on their ID. */
export function fullName(first: string | null | undefined, middle: string | null | undefined, last: string | null | undefined): string {
  return [first, middle, last].map(s => (s || '').trim()).filter(Boolean).join(' ');
}

/**
 * A full legal name typed in one box (an invite or a director record) as first / middle / last:
 * the first word, the last word, and anything between as the middle name. The customer checks it on Your profile.
 */
export function splitFullName(name: string | null | undefined): { firstName: string; middleName: string; lastName: string } {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? '', middleName: '', lastName: '' };
  return { firstName: parts[0], middleName: parts.slice(1, -1).join(' '), lastName: parts[parts.length - 1] };
}

/** Initials stay first + last name. */
export function getInitials(firstName: string | null | undefined, lastName: string | null | undefined): string {
  return ((firstName?.[0] || '') + (lastName?.[0] || '')).toUpperCase() || '?';
}

/** A repayment as dollar figures, weekly and monthly: "$106 a week · $460 a month" (both from the API). */
export const repaymentPair = (weekly: number | null | undefined, monthly: number | null | undefined): string =>
  `${aud(weekly)} a week · ${aud(monthly)} a month`;
