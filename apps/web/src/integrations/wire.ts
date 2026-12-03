/**
 * WIRE FORMAT — journey state as it is sent to the Lumio API.
 * ─────────────────────────────────────────────────────────────────────────────
 * The API runs the engines (live estimates and saves), builds the Aion sections
 * and checks mandatory fields from exactly this JSON:
 *
 *   • Date at local midnight → 'YYYY-MM-DD' (a calendar date: DOB, pay dates)
 *   • any other Date         → ISO-8601 timestamp
 *   • File / Blob, functions, undefined → dropped (files go via /documents)
 *   • UI-only keys (WIRE_EXCLUDE) → dropped
 *   • fields we never collect (NEVER_SEND, for example an old full card number) → dropped
 *
 * The engines accept either form (services/api/app/engine/dates.py).
 */

/** State keys that only matter to this browser tab (`blocked` is the Continue-pressed marker). */
export const WIRE_EXCLUDE = new Set<string>(['quoteLog', 'theme', 'consoleOpen', 'managerMode', 'blocked', 'bankWhatIf']);

/** Fields never sent at any depth: a full card number from an older saved journey (we don't collect it any more). */
const NEVER_SEND = new Set<string>(['cardNum']);

/** JSON value as sent on the wire. */
export type WireValue = string | number | boolean | null | WireValue[] | { [key: string]: WireValue };
/** Journey state as plain JSON (the body the Lumio API receives). */
export type WireState = Record<string, WireValue>;

const pad = (n: number): string => String(n).padStart(2, '0');

function dateToWire(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null;
  const midnight = d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
  return midnight ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : d.toISOString();
}

function convert(v: unknown): WireValue | undefined {
  if (v === undefined || typeof v === 'function') return undefined;
  if (v === null || typeof v !== 'object') return typeof v === 'number' && !Number.isFinite(v) ? null : v as string | number | boolean | null;
  if (v instanceof Date) return dateToWire(v);
  if (typeof Blob !== 'undefined' && v instanceof Blob) return undefined;
  if (v instanceof Set) return [...v].map(convert) as WireValue[];
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]: [unknown, unknown]) => [k, convert(x)])) as { [key: string]: WireValue };
  if (Array.isArray(v)) return v.map(x => { const c = convert(x); return c === undefined ? null : c; });
  const out: { [key: string]: WireValue } = {};
  for (const [k, x] of Object.entries(v)) {
    if (NEVER_SEND.has(k)) continue;
    const c = convert(x);
    if (c !== undefined) out[k] = c;
  }
  return out;
}

/** Journey state → plain JSON for the API. */
export function toWire(state: object | null | undefined): WireState {
  const out: WireState = {};
  for (const [k, v] of Object.entries(state || {})) {
    if (WIRE_EXCLUDE.has(k)) continue;
    const c = convert(v);
    if (c !== undefined) out[k] = c;
  }
  return out;
}
