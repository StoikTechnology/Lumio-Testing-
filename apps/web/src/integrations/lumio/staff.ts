/**
 * STAFF API (staff build only — the assessment console)
 * ─────────────────────────────────────────────────────────────────────────────
 * The console shows the full Python assessment (POST /v1/staff/assess) and works the
 * server-side pricing controls, quote log and saved record (/v1/staff/*). Every call
 * carries the signed-in staff member's bearer token; the API checks roles (pricing
 * changes need `manager`).
 *
 * The token is entered once in the console and kept in sessionStorage (cleared when the
 * tab closes). For local development VITE_LUMIO_STAFF_TOKEN pre-fills it — never set
 * that for a deployed build. Production: put the staff build behind your identity
 * provider and issue tokens there (services/api STAFF_TOKENS / OIDC).
 *
 * Never imported by the customer build (VITE_ASSESSMENT_CONSOLE=off): AppContext only
 * loads this module dynamically when the console is enabled.
 */
import { call } from './client';
import type {
  PricingControlsSaved, PricingControlsUpdate, PricingControlsView, QuoteLogView, QuoteRequest, StaffApplicationDetail, StaffAssessRequest,
  StaffAssessResponse,
} from './types';

const KEY = 'ul.lumio.staff.v1';
const DEV_TOKEN: string = import.meta.env.DEV ? (import.meta.env.VITE_LUMIO_STAFF_TOKEN || '') : '';

const listeners = new Set<(token: string | null) => void>();
let token: string | null = (() => {
  try { return sessionStorage.getItem(KEY) || DEV_TOKEN || null; } catch { return DEV_TOKEN || null; }
})();

export const staffToken = (): string | null => token;

export function setStaffToken(next: string | null): void {
  token = next?.trim() || null;
  try { if (token) sessionStorage.setItem(KEY, token); else sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
  listeners.forEach(fn => fn(token));
}

export function onStaffToken(fn: (token: string | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const auth = (): Record<string, string> => ({ Authorization: `Bearer ${token ?? ''}` });

export const staffApi = {
  assess: (body: StaffAssessRequest, signal?: AbortSignal) => call<StaffAssessResponse>('POST', '/v1/staff/assess', { body, headers: auth(), signal }),
  pricingControls: () => call<PricingControlsView>('GET', '/v1/staff/pricing-controls', { headers: auth() }),
  setPricingControls: (body: PricingControlsUpdate) => call<PricingControlsSaved>('PUT', '/v1/staff/pricing-controls', { body, headers: auth() }),
  quotes: () => call<QuoteLogView>('GET', '/v1/staff/quotes', { headers: auth() }),
  recordQuote: (body: QuoteRequest) => call<{ id: number }>('POST', '/v1/staff/quotes', { body, headers: auth() }),
  application: (id: string) => call<StaffApplicationDetail>('GET', `/v1/staff/applications/${encodeURIComponent(id)}`, { headers: auth() }),
};
