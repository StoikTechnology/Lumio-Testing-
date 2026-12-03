/**
 * Dates arrive either as Date objects (form inputs) or as strings (the API's JSON,
 * saved journey state). A date-only string 'YYYY-MM-DD' is a calendar date, so it
 * becomes LOCAL midnight — never UTC, which would shift the day west of Greenwich.
 */
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function asDate(v: unknown): Date | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === 'string') {
    const m = DATE_ONLY.exec(v);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const d = new Date(v as string | number | Date);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Whole years old on `today` (null when the date of birth isn't a date). Same rule as the API's
 * app/engine/applicant_profile.py _age_from: a year is counted once the birthday has been reached.
 */
export function ageOn(dob: unknown, today: Date = new Date()): number | null {
  const d = asDate(dob);
  if (!d) return null;
  const before = today.getMonth() < d.getMonth() || (today.getMonth() === d.getMonth() && today.getDate() < d.getDate());
  return today.getFullYear() - d.getFullYear() - (before ? 1 : 0);
}

/** The date someone born on `dob` turns `years` old (29 February rolls to 1 March), or null. */
export function birthdayAt(dob: unknown, years: number): Date | null {
  const d = asDate(dob);
  return d ? new Date(d.getFullYear() + years, d.getMonth(), d.getDate()) : null;
}

/** "12 October 2027" (dates in prose, docs/CONTENT_STYLE.md), or '' when the value is not a date. */
export function longDate(v: unknown): string {
  const d = asDate(v);
  return d ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
}

/** "17 Sep 2026" (en-AU), or '—' when the value is not a date. */
export function shortDate(v: unknown): string {
  const d = asDate(v);
  return d ? d.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
}
