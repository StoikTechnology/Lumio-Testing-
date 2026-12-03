import { normaliseAustralianMobile } from '../../utils/australianMobile';

/** The one hint for every mobile field. */
export const MOBILE_HINT = 'An Australian mobile, for example 0412 345 678.';

/** "+61412345678" | "412345678" | "0412 345 678" → the 9 digits after +61 (may be partial). */
export function mobileDigits(value: unknown): string {
  return normaliseAustralianMobile(value);
}

/** E.164 (+614xxxxxxxx) for a complete mobile, "+61…" while partial, "" when empty. */
export function toE164Mobile(value: unknown): string {
  const d = mobileDigits(value);
  return d ? `+61${d}` : '';
}

/** Display format: 0412 345 678. */
export function formatMobile(value: unknown): string {
  const d = mobileDigits(value);
  if (!d) return '';
  const n = `0${d}`;
  if (n.length <= 4) return n;
  if (n.length <= 7) return `${n.slice(0, 4)} ${n.slice(4)}`;
  return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
}

export function mobileError(value: unknown, required = true): string | null {
  const d = mobileDigits(value);
  if (!d) return required ? 'Enter your mobile number, for example 0412 345 678.' : null;
  return /^4\d{8}$/.test(d) ? null : 'Enter a mobile number starting with 04, for example 0412 345 678.';
}
