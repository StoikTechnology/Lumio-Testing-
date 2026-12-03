/**
 * Retry policy for live estimates (hooks/useAssessment.ts) — pure, so it is unit-tested in Node.
 *
 *   • network failure / 5xx  → back off 2 s, 4 s, 8 s, 16 s, then every 30 s; give up after
 *                              MAX_ATTEMPTS until the customer changes an answer (or a refresh)
 *   • 429 rate limited       → not an error: the estimate is "updating"; wait the Retry-After the
 *                              API sent (else the back-off), within the same attempt cap
 *   • any other 4xx          → no retry (the request itself is wrong)
 */
import { isTransient } from '../integrations/lumio/client';

export const RETRY_BASE_MS = 2000;
export const RETRY_MAX_MS = 30_000;
export const MAX_ATTEMPTS = 8;

export interface RetryPlan {
  /** Wait this long, then re-run the estimate. */
  delayMs: number;
  /** Rate limited: show "updating", not an error. */
  rateLimited: boolean;
}

export function backoffMs(attempt: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempt));
}

/** What to do after a failed estimate; `attempt` is the number of retries already made for this input. */
export function retryPlan(e: unknown, attempt: number): RetryPlan | null {
  if (!isTransient(e) || attempt >= MAX_ATTEMPTS) return null;
  const err = e as { status?: number; retryAfter?: number };
  if (err.status === 429) {
    const ra = err.retryAfter;
    const delayMs = ra !== undefined ? Math.min(60_000, Math.max(1000, ra * 1000)) : backoffMs(attempt);
    return { delayMs, rateLimited: true };
  }
  return { delayMs: backoffMs(attempt), rateLimited: false };
}
