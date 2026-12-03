/**
 * LIVE ASSESSMENT FROM THE API
 * ─────────────────────────────────────────────────────────────────────────────
 * The browser has no engines. Whenever the journey state changes this hook posts it
 * (wire format) to the Lumio API — debounced — and keeps the last good result on
 * screen while a newer one is on its way, so estimates feel live without blanking on
 * every keystroke. Stale requests are aborted; failures keep the last result and
 * retry with back-off.
 *
 *   customer journey  POST /v1/estimate, or /v1/applications/{id}/estimate once an
 *                     application exists (verified payslips / credit file / bank)
 *   staff build       POST /v1/staff/assess when a staff member is signed in to the
 *                     console: the full assessment for the console + the customer view
 *                     for the journey, with the console's simulated external data
 *                     (credit score, bank conduct, demo payslips) as what-ifs
 *
 * The API caches results in Redis by a hash of the hardened state, so an unchanged
 * state costs no engine time.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { estimate } from '../integrations/lumio/client';
import { retryPlan } from './estimateRetry';
import { whatIfFrom } from '../integrations/lumio/whatIf';
import { useLumioSync } from '../integrations/lumio/useLumioSync';
import { toWire } from '../integrations/wire';
import type { Assessment } from '../types/assessment';
import type { JourneyState } from '../types/journey';
import type { CustomerAssessment } from '../integrations/lumio/types';
import type { WireState } from '../integrations/wire';

/** The staff console is compiled out of the customer build (VITE_ASSESSMENT_CONSOLE=off). */
const STAFF_BUILD = import.meta.env.VITE_ASSESSMENT_CONSOLE !== 'off';
type StaffModule = typeof import('../integrations/lumio/staff');

/** Debounce while typing; the first estimate goes immediately. */
export const ESTIMATE_DEBOUNCE_MS = 300;

export type EstimateStatus = 'loading' | 'ready' | 'error';

export interface LiveAssessment {
  /** Customer view of the latest good result (null until the first one arrives). */
  customer: CustomerAssessment | null;
  /** Full staff assessment (staff build, signed in to the console); null otherwise. */
  staff: Assessment | null;
  /** 'loading' before the first result; 'error' when the API is unreachable and nothing has arrived yet. */
  status: EstimateStatus;
  /** A newer estimate is on its way (the current one stays on screen). */
  updating: boolean;
  /** The last request failed (retrying automatically); the previous result, if any, is still shown. */
  error: string | null;
  /** Staff sign-in problem (missing / rejected token) — the journey falls back to the customer estimate. */
  staffError: string | null;
  /** Re-run now (e.g. after a server-side change such as pricing controls or a new document). */
  refresh: () => void;
}

interface Options {
  /** The main application. Isolated stores (director / joint portals) get anonymous estimates
   * — never the applicant's application data — and never use the staff console. */
  main: boolean;
}

export function useAssessment(state: JourneyState, { main }: Options): LiveAssessment {
  const sync = useLumioSync();
  const [customer, setCustomer] = useState<CustomerAssessment | null>(null);
  const [staff, setStaff] = useState<Assessment | null>(null);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const attempt = useRef(0);
  const inflight = useRef<AbortController | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKey = useRef<string | null>(null);
  const first = useRef(true);
  /** The staff token the API rejected (401/403): no more staff assessments until the token changes. */
  const rejectedToken = useRef<string | null>(null);

  // Staff sign-in (staff build only; the module is code-split out of the customer build).
  const [staffMod, setStaffMod] = useState<StaffModule | null>(null);
  const [staffToken, setStaffTokenState] = useState<string | null>(null);
  useEffect(() => {
    if (!STAFF_BUILD || !main) return;
    let off: (() => void) | undefined;
    let live = true;
    import('../integrations/lumio/staff').then(m => {
      if (!live) return;
      setStaffMod(m);
      setStaffTokenState(m.staffToken());
      off = m.onStaffToken(t => { rejectedToken.current = null; setStaffTokenState(t); setStaffError(null); });
    }).catch(() => { /* console unavailable — customer estimates still work */ });
    return () => { live = false; off?.(); };
  }, [main]);

  const staffMode = !!(staffMod && staffToken);
  const wire = useMemo<WireState>(() => toWire(state), [state]);
  const whatIf = useMemo(() => (staffMode ? whatIfFrom(state) : null), [staffMode, state]);
  const appId = main ? sync.applicationId : null;
  const key = useMemo(() => JSON.stringify([wire, whatIf, appId, staffMode, staffToken]), [wire, whatIf, appId, staffMode, staffToken]);

  useEffect(() => {
    const delay = first.current ? 0 : ESTIMATE_DEBOUNCE_MS;
    first.current = false;
    // New input (not a retry): start the back-off again.
    if (key !== lastKey.current) { lastKey.current = key; attempt.current = 0; }
    const timer = setTimeout(async () => {
      inflight.current?.abort();
      const ctl = new AbortController();
      inflight.current = ctl;
      setUpdating(true);
      let keepUpdating = false;
      try {
        if (staffMode && staffMod && rejectedToken.current !== staffToken) {
          try {
            const r = await staffMod.staffApi.assess({ state: wire, applicationId: appId, whatIf }, ctl.signal);
            if (ctl.signal.aborted) return;
            setStaff(r.assessment);
            setCustomer(r.customer);
            setStaffError(null);
          } catch (e) {
            const s = (e as { status?: number }).status;
            if (s !== 401 && s !== 403) throw e;
            // Token missing / rejected: stop calling staff assess until the token changes, and keep the
            // journey working on the customer estimate (same run — no second request on the next render).
            rejectedToken.current = staffToken;
            setStaffError(s === 401 ? 'Your staff sign in has expired. Sign in again.' : "This staff role can't run assessments.");
            setStaff(null);
            const c = await estimate(wire, ctl.signal, { anonymous: !main });
            if (ctl.signal.aborted) return;
            setCustomer(c);
          }
        } else {
          const c = await estimate(wire, ctl.signal, { anonymous: !main });
          if (ctl.signal.aborted) return;
          setCustomer(c);
          setStaff(null);
        }
        attempt.current = 0;
        setError(null);
      } catch (e) {
        if ((e as Error).name === 'AbortError' || ctl.signal.aborted) return;
        // Unreachable API / server error: capped back-off, the last result stays on screen.
        // Rate limited (429): not an error — stay "updating" and retry after Retry-After.
        const plan = retryPlan(e, attempt.current);
        if (plan?.rateLimited) keepUpdating = true;
        else setError((e as Error).message || "We can't show estimates right now");
        if (plan) {
          attempt.current += 1;
          retryTimer.current = setTimeout(() => { retryTimer.current = null; setNonce(n => n + 1); }, plan.delayMs);
        } else if ((e as { status?: number }).status === 429) {
          setError('Estimates are busy right now. Change an answer to try again.');
        }
      } finally {
        if (inflight.current === ctl) { inflight.current = null; setUpdating(keepUpdating); }
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      // A pending back-off retry belongs to the previous input (or an unmounted hook).
      if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    };
    // `key` captures every input (state, what-ifs, application, staff sign-in); `nonce` forces a re-run.
  }, [key, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { inflight.current?.abort(); if (retryTimer.current) clearTimeout(retryTimer.current); }, []);

  const refresh = useCallback(() => { attempt.current = 0; setNonce(n => n + 1); }, []);
  const status: EstimateStatus = customer ? 'ready' : error ? 'error' : 'loading';
  return { customer, staff, status, updating, error, staffError, refresh };
}
