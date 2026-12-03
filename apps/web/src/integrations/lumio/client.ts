/**
 * LUMIO API CLIENT (browser)
 * ─────────────────────────────────────────────────────────────────────────────
 * The journey has no engines of its own: every estimate, ranking, rate, likelihood,
 * serviceability figure and payslip extraction comes from the Lumio core API
 * (services/api, FastAPI — Python engines, the decision of record).
 *
 *   • while the customer types: estimate() — POST /v1/estimate, or
 *     POST /v1/applications/{id}/estimate once an application exists (uses its
 *     verified data); see hooks/useAssessment.ts
 *   • when the customer presses Continue: syncScreen() — the raw answers for that
 *     screen go to PUT /journey in wire format; the API re-runs the engines, checks
 *     the mandatory fields, then builds, versions and saves the journey sections in
 *     Postgres — the Aion (Anika workplace) system of record the staff workspace reads.
 *
 *   VITE_LUMIO_API_URL  e.g. https://api.unifiedloans.com.au   (required; dev default http://localhost:8000)
 *
 * The browser never holds provider keys. Wire types: ./types.ts (generated from
 * the OpenAPI contract). The resume token lives in sessionStorage (cleared when
 * the tab closes).
 */
import { toWire } from '../wire';
import type { WireState } from '../wire';
import type { JourneyState } from '../../types/journey';
import type {
  AccountChannel, AccountCodesSent, AccountStatus, BankConnectionView,
  AionSections, AnikaExplanation, AnikaTopic, ApiErrorBody, ApplicationStatusResponse, CreatedApplication, CustomerAssessment,
  DocumentView, InvitePartyResponse, JourneySaveResponse, LogStatus, PanelLenders, PartyInvite, PartyKind, PortalCodeResponse, PortalContext,
  PortalPreview, PortalSaveResponse, PortalVerifyResponse, SectionUpdate, SubmitResponse, SyncSnapshot, SyncState,
  VersionConflictDetails,
} from './types';

const configured = (import.meta.env?.VITE_LUMIO_API_URL || '').replace(/\/$/, '');
/** API base URL. Development falls back to the local API; a production build must set VITE_LUMIO_API_URL. */
export const API_URL: string = configured || (import.meta.env?.DEV ? 'http://localhost:8000' : '');
if (!API_URL) console.error('VITE_LUMIO_API_URL is not set — the journey needs the Lumio API for estimates and saving.');

const SS_KEY = 'ul.lumio.session.v1';
const PORTAL_KEY = (token: string): string => `ul.lumio.portal.${token.slice(0, 12)}`;

const listeners = new Set<(snap: SyncSnapshot) => void>();
const state: SyncState = {
  applicationId: null, token: null, stateVersion: null,
  status: 'idle',                 // idle | syncing | saved | retrying | error
  sections: {},                   // key → { label, version, status: 'saved', savedAt }
  parties: {},                    // ref → { kind, status, progress }
  log: [],                        // newest first: { at, op, ref, status, message }
  creditBand: null, applicationStatus: null, submitted: false, submittedAt: null,
  missing: null,                  // server-side mandatory-field result, when it disagrees with the browser
  submittedOffer: null,           // the chosen lender's estimate at submission (Dashboard)
};
const emit = () => { const snap = snapshot(); listeners.forEach(fn => fn(snap)); };
export const snapshot = (): SyncSnapshot => ({ ...state, sections: { ...state.sections }, parties: { ...state.parties }, log: [...state.log] });
export function subscribe(fn: (snap: SyncSnapshot) => void): () => void { listeners.add(fn); fn(snapshot()); return () => listeners.delete(fn); }

const log = (op: string, ref: string | null | undefined, status: LogStatus, message: string): void => {
  state.log.unshift({ at: new Date().toISOString(), op, ref, status, message });
  state.log.length = Math.min(state.log.length, 200);
};

try {
  const s: Pick<Partial<SyncState>, 'applicationId' | 'token' | 'stateVersion' | 'submittedOffer'> | null = JSON.parse(sessionStorage.getItem(SS_KEY) || 'null');
  if (s) Object.assign(state, { applicationId: s.applicationId, token: s.token, stateVersion: s.stateVersion ?? null, submittedOffer: s.submittedOffer ?? null });
} catch { /* storage blocked */ }
const save = () => {
  try { sessionStorage.setItem(SS_KEY, JSON.stringify({ applicationId: state.applicationId, token: state.token, stateVersion: state.stateVersion, submittedOffer: state.submittedOffer })); } catch { /* storage blocked */ }
};

/* ── transport ───────────────────────────────────────────────────────── */
export interface ApiErrorInit {
  status?: number;
  code?: string;
  details?: unknown;
  /** Seconds from a Retry-After header (429 / 503), when the API sent one. */
  retryAfter?: number;
}

export class ApiError extends Error {
  declare status: number | undefined;
  declare code: string | undefined;
  declare details: unknown;
  declare retryAfter: number | undefined;
  constructor(message: string, { status, code, details, retryAfter }: ApiErrorInit = {}) {
    super(message); this.status = status; this.code = code; this.details = details; this.retryAfter = retryAfter;
  }
}

/** Retry-After in seconds (delta-seconds or an HTTP date); undefined when absent / unparseable. */
export function parseRetryAfter(v: string | null): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  if (Number.isFinite(n)) return Math.max(0, n);
  const at = Date.parse(v);
  return Number.isNaN(at) ? undefined : Math.max(0, (at - Date.now()) / 1000);
}

/** Network failure or a 5xx — worth retrying (as opposed to a 4xx the caller must fix). */
export const isTransient = (e: unknown): boolean => {
  const s = (e as ApiError | null)?.status;
  return s === 0 || s === 429 || (s !== undefined && s >= 500);
};

export interface CallOptions {
  body?: unknown;
  headers?: Record<string, string>;
  form?: FormData;
  signal?: AbortSignal;
}

/** Sends a request. The demo build (VITE_DEMO_RUNTIME=pyodide) answers it in the browser instead, with
 * the API's own Python code in a Web Worker (src/demo, docs/DEMO.md); other builds never include that code. */
const send = (url: string, init: RequestInit): Promise<Response> =>
  import.meta.env.VITE_DEMO_RUNTIME === 'pyodide' ? import('../../demo/transport').then(m => m.demoFetch(url, init)) : fetch(url, init);

/** One API call; resolves the parsed JSON body (null for 204 No Content). Aborted calls reject with the AbortError. */
export async function call<T>(method: string, path: string, { body, headers = {}, form, signal }: CallOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await send(`${API_URL}${path}`, {
      method,
      headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError("We can't connect right now. Check your internet connection and try again.", { status: 0, code: 'offline' });
  }
  if (res.status === 204) return null as T;      // only DELETE endpoints answer 204; they're called with T = null
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json as ApiErrorBody | null;
    throw new ApiError(err?.error?.message || 'Something went wrong on our side. Try again in a moment', {
      status: res.status, code: err?.error?.code, details: err?.error?.details, retryAfter: parseRetryAfter(res.headers.get('Retry-After')),
    });
  }
  return json as T;
}
const authed = () => ({ Authorization: `Bearer ${state.token}` });

let chain: Promise<unknown> = Promise.resolve();
const enqueue = <T,>(fn: () => T | Promise<T>): Promise<T> => (chain = chain.then(fn, fn));     // keep operations ordered

/* ── live estimates (no engines in the browser) ──────────────────────── */
/**
 * The customer view of the Python assessment for these (unsaved) answers. Once an
 * application exists the API also uses its verified data (payslips, credit file, bank).
 */
export function estimate(wire: WireState, signal?: AbortSignal, { anonymous = false }: { anonymous?: boolean } = {}): Promise<CustomerAssessment> {
  if (!anonymous && state.applicationId && state.token) {
    return call<CustomerAssessment>('POST', `/v1/applications/${state.applicationId}/estimate`, { body: { state: wire }, headers: authed(), signal });
  }
  return call<CustomerAssessment>('POST', '/v1/estimate', { body: { state: wire }, signal });
}

/** Forget this tab's application (staff console demo customers start a fresh one). */
export function startOver(): void {
  Object.assign(state, {
    applicationId: null, token: null, stateVersion: null, status: 'idle', sections: {}, parties: {}, creditBand: null,
    applicationStatus: null, submitted: false, submittedAt: null, missing: null, submittedOffer: null,
  });
  save();
  emit();
}

/* ── reference data computed by the engines ──────────────────────────── */
let panelPromise: Promise<PanelLenders> | null = null;
/** Lenders on the panel per Lender Metrix product (cached for the session; retried after a failure). */
export function panelLenders(): Promise<PanelLenders> {
  panelPromise ??= call<PanelLenders>('GET', '/v1/reference/panel-lenders').catch((e: unknown) => { panelPromise = null; throw e; });
  return panelPromise;
}
let sectionsPromise: Promise<AionSections> | null = null;
/** The Aion section catalogue (labels, which screen completes which section). */
export function aionSections(): Promise<AionSections> {
  sectionsPromise ??= call<AionSections>('GET', '/v1/reference/aion-sections').catch((e: unknown) => { sectionsPromise = null; throw e; });
  return sectionsPromise;
}

/* ── application lifecycle ───────────────────────────────────────────── */
export function ensureApplication(st: JourneyState): Promise<string | null> {
  if (state.applicationId) return Promise.resolve(state.applicationId);
  return enqueue(async () => {
    if (state.applicationId) return state.applicationId;
    try {
      const r = await call<CreatedApplication>('POST', '/v1/applications', { body: { channel: 'lumio-web', loanUse: st.loanUse || null, product: st.loanType || null } });
      Object.assign(state, { applicationId: r.applicationId, token: r.resumeToken, stateVersion: 0, applicationStatus: 'draft' });
      log('create', r.applicationId, 'ok', 'Application created');
      save();
    } catch (e) { state.status = isTransient(e) ? 'retrying' : 'error'; log('create', null, 'error', (e as Error).message); }
    emit();
    return state.applicationId;
  });
}

function applySections(list: SectionUpdate[] | null | undefined): void {
  const now = new Date().toISOString();
  for (const s of list || []) {
    const prev = state.sections[s.key];
    // An unchanged section keeps the time its current version was saved.
    const savedAt = s.savedAt ?? (s.changed || !prev?.savedAt ? now : prev.savedAt);
    state.sections[s.key] = { ...prev, label: s.label ?? prev?.label ?? s.key, version: s.version,
      status: s.status, changed: s.changed, savedAt, error: null };
    if (s.changed) log('section', s.key, 'ok', `${state.sections[s.key].label} v${s.version} saved`);
  }
}

async function putJourney(screenId: string, st: JourneyState, retry = true): Promise<JourneySaveResponse> {
  const body = { screen: screenId, state: toWire(st), stateVersion: state.stateVersion };
  try {
    const r = await call<JourneySaveResponse>('PUT', `/v1/applications/${state.applicationId}/journey`, { body, headers: authed() });
    state.stateVersion = r.stateVersion;
    applySections(r.sections);
    if (r.credit?.scoreBand) { state.creditBand = r.credit.scoreBand; log('credit-check', r.credit.bureau, 'ok', `${r.credit.enquiryType} · ${r.credit.scoreBand}`); }
    state.missing = null;
    save();
    return r;
  } catch (e) {
    const err = e as ApiError;
    if (err.status === 412 && retry) {
      // Edited on another device: this device's answers are the newest — adopt the server version and resend once.
      state.stateVersion = (err.details as VersionConflictDetails | undefined)?.current ?? null;
      log('journey', screenId, 'warn', 'Updated on another device — saving your latest answers');
      return putJourney(screenId, st, false);
    }
    throw e;
  }
}

/** Called by AppContext when the customer completes a screen. */
export function syncScreen(screenId: string | undefined, st: JourneyState): Promise<void> {
  if (!screenId) return Promise.resolve();
  return ensureApplication(st).then(() => enqueue(async () => {
    if (!state.applicationId) return;
    // After submission the answers are locked (the API answers 409); documents still upload separately.
    if (state.submitted || state.applicationStatus === 'submitted') return;
    state.status = 'syncing'; emit();
    try {
      await putJourney(screenId, st);
      if (screenId === 'lenders' && st.selectedLender && !state.submitted) await submit(st.selectedLender);
      state.status = 'saved';
    } catch (e) {
      const err = e as ApiError;
      state.status = isTransient(err) ? 'retrying' : 'error';
      if (err.code === 'incomplete') state.missing = err.details;
      log('journey', screenId, 'error', err.message);
    }
    emit();
    scheduleRefresh(1500);
  }));
}

/** Staff console "Refresh": re-read the saved record. */
export function refreshRecord(): Promise<void> {
  return enqueue(async () => {
    if (!state.applicationId) return;
    state.status = 'syncing'; emit();
    try { await refreshStatus(); state.status = 'saved'; } catch (e) { state.status = 'error'; log('sync', null, 'error', (e as Error).message); }
    emit();
  });
}

async function submit(selectedLenderId: string): Promise<void> {
  try {
    const r = await call<SubmitResponse>('POST', `/v1/applications/${state.applicationId}/submit`, { body: { selectedLenderId }, headers: { ...authed(), 'Idempotency-Key': `submit-${state.applicationId}` } });
    const card = r.assessment.cards?.find(c => c.id === selectedLenderId);
    const submittedOffer = card ? { lenderId: card.id, displayName: card.displayName, weekly: card.weekly, rate: card.rate, comp: card.comp } : null;
    Object.assign(state, { submitted: true, applicationStatus: r.status, submittedOffer });
    save();
    log('submit', selectedLenderId, 'ok', `Submitted · decision record #${r.decisionRecord}`);
  } catch (e) { log('submit', selectedLenderId, 'error', (e as Error).message); throw e; }
}

/* ── documents (payslips are extracted server-side by the Anika LLM service) ── */
export async function uploadDocument(st: JourneyState, file: File, kind: string, owner: 'primary' | 'partner' = 'primary'): Promise<DocumentView> {
  await ensureApplication(st);
  if (!state.applicationId) throw new ApiError("We couldn't upload your document because we can't connect right now. Check your internet connection and try again.", { status: 0, code: 'offline' });
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  form.append('owner', owner);
  const r = await call<DocumentView>('POST', `/v1/applications/${state.applicationId}/documents`, { form, headers: authed() });
  log('document', file.name, 'ok', `${kind} uploaded${r.extraction ? ` · Anika ${r.extraction.status}` : ''}`);
  emit();
  return r;
}

/** This application's documents with their current extraction (pending extractions finish in the background). */
export async function listDocuments(): Promise<DocumentView[]> {
  if (!state.applicationId) return [];
  return call<DocumentView[]>('GET', `/v1/applications/${state.applicationId}/documents`, { headers: authed() });
}

/* ── Create account: email and mobile verification codes ─────────────── */
/** Whether this application's email and mobile are verified (null before an application exists). */
export async function accountStatus(): Promise<AccountStatus | null> {
  if (!state.applicationId) return null;
  return call<AccountStatus>('GET', `/v1/applications/${state.applicationId}/account`, { headers: authed() });
}

/** Sends a six digit code to the email and / or mobile. Development and demo answers include the codes (devCodes). */
export async function sendAccountCodes(st: JourneyState, email: string, mobile: string, channels: AccountChannel[] = ['email', 'mobile']): Promise<AccountCodesSent> {
  await ensureApplication(st);
  if (!state.applicationId) throw new ApiError("We couldn't send your codes because we can't connect right now. Check your internet connection and try again.", { status: 0, code: 'offline' });
  const r = await call<AccountCodesSent>('POST', `/v1/applications/${state.applicationId}/account/codes`, { body: { email, mobile, channels }, headers: authed() });
  log('account', channels.join(' and '), 'ok', 'Verification codes sent');
  emit();
  return r;
}

export async function verifyAccountCodes(emailCode: string, mobileCode: string): Promise<AccountStatus> {
  const r = await call<AccountStatus>('POST', `/v1/applications/${state.applicationId}/account/verify`, { body: { emailCode, mobileCode }, headers: authed() });
  log('account', null, 'ok', 'Email and mobile verified');
  emit();
  return r;
}

/* ── Connect your bank (open banking provider through the API) ──────── */
export async function bankConnection(): Promise<BankConnectionView | null> {
  if (!state.applicationId) return null;
  return call<BankConnectionView>('GET', `/v1/applications/${state.applicationId}/bank`, { headers: authed() });
}

export async function connectBank(st: JourneyState, institutions: string[], months: number, consent: boolean): Promise<BankConnectionView> {
  await ensureApplication(st);
  if (!state.applicationId) throw new ApiError("We couldn't connect your bank because we can't reach Lumio Finance right now. Check your internet connection and try again.", { status: 0, code: 'offline' });
  const r = await call<BankConnectionView>('POST', `/v1/applications/${state.applicationId}/bank/connect`, { body: { institutions, months, consent }, headers: authed() });
  log('bank', r.provider.id, 'ok', `Bank ${r.status}`);
  emit();
  return r;
}

export async function disconnectBank(): Promise<BankConnectionView | null> {
  if (!state.applicationId) return null;
  const r = await call<BankConnectionView>('DELETE', `/v1/applications/${state.applicationId}/bank`, { headers: authed() });
  log('bank', r.provider.id, 'ok', 'Bank disconnected');
  emit();
  return r;
}

export async function removeDocument(documentId: string | null | undefined): Promise<void> {
  if (!documentId || !state.applicationId) return;
  await call<null>('DELETE', `/v1/applications/${state.applicationId}/documents/${documentId}`, { headers: authed() });
}

/* ── directors / joint applicants ────────────────────────────────────── */
/** The API emails a private link and SMSes a one-time code. Returns { token, link, code } in development. */
export async function inviteParty(
  st: JourneyState,
  { ref, kind, name, email, mobile }: { ref: string; kind: PartyKind; name?: string | null; email?: string | null; mobile?: string | null },
): Promise<PartyInvite> {
  await ensureApplication(st);
  if (!state.applicationId) throw new ApiError("We couldn't send the link because we can't connect right now. Check your internet connection and try again.", { status: 0, code: 'offline' });
  const r = await call<InvitePartyResponse>('POST', `/v1/applications/${state.applicationId}/parties`, { body: { partyRef: ref, kind, name, email: email || null, mobile: mobile || null }, headers: authed() });
  state.parties[ref] = { kind, status: r.status, progress: 0 };
  log('party', ref, 'ok', `${kind === 'joint' ? 'Joint applicant' : 'Director'} invited`);
  emit();
  scheduleRefresh(4000);
  const link = r.devPartyToken ? `${window.location.origin}${window.location.pathname}#party-${r.devPartyToken}` : null;
  return { token: r.devPartyToken ?? null, link, code: r.devCode ?? null, expiresAt: r.expiresAt };
}

/* ── status from the API (saved sections, submission, invited parties) ── */
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleRefresh(ms: number): void { clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshStatus, ms); }

export async function refreshStatus(): Promise<void> {
  if (!state.applicationId) return;
  try {
    const r = await call<ApplicationStatusResponse>('GET', `/v1/applications/${state.applicationId}`, { headers: authed() });
    state.applicationStatus = r.status;
    state.submittedAt = r.submittedAt;
    state.creditBand = r.credit?.scoreBand ?? state.creditBand;
    state.submitted = state.submitted || r.status === 'submitted';
    for (const [k, v] of Object.entries(r.sections || {})) {
      state.sections[k] = { ...state.sections[k], label: v.label, version: v.version, status: v.status, savedAt: v.savedAt, error: null };
    }
    for (const p of r.parties || []) state.parties[p.ref] = { kind: p.kind, status: p.status, progress: p.progress };
    emit();
    // Sections are saved synchronously; only invited people finishing their private profile is worth polling for.
    if ((r.parties || []).some(p => p.status !== 'completed')) scheduleRefresh(4000);
  } catch (e) {
    if (isTransient(e)) scheduleRefresh(10000);   // offline / server error: try again later
  }
}

/** Anika's plain-English explanation of the current estimate (LLM service via the API). */
export async function fetchAnika(topic: AnikaTopic): Promise<AnikaExplanation | null> {
  if (!state.applicationId) return null;
  try { return await call<AnikaExplanation>('GET', `/v1/applications/${state.applicationId}/anika/${topic}`, { headers: authed() }); } catch { return null; }
}

/* ── private portal (director / joint applicant) ─────────────────────── */
const portalHeaders = (token: string): Record<string, string> => {
  let session: string | null = null;
  try { session = sessionStorage.getItem(PORTAL_KEY(token)); } catch { /* storage blocked */ }
  return { 'X-Party-Token': token, ...(session ? { 'X-Portal-Session': session } : {}) };
};
export const portal = {
  preview: (token: string) => call<PortalPreview>('GET', '/v1/portal/preview', { headers: { 'X-Party-Token': token } }),
  async verify(token: string, code: string): Promise<PortalVerifyResponse> {
    const r = await call<PortalVerifyResponse>('POST', '/v1/portal/verify', { body: { code }, headers: { 'X-Party-Token': token } });
    try { sessionStorage.setItem(PORTAL_KEY(token), r.sessionToken); } catch { /* storage blocked */ }
    return r;
  },
  hasSession(token: string): boolean { try { return !!sessionStorage.getItem(PORTAL_KEY(token)); } catch { return false; } },
  load: (token: string) => call<PortalContext>('GET', '/v1/portal', { headers: portalHeaders(token) }),
  save: (token: string, screen: string | undefined, st: JourneyState, stateVersion: number | null) => call<PortalSaveResponse>('PUT', '/v1/portal/journey', { body: { screen, state: toWire(st), stateVersion }, headers: portalHeaders(token) }),
  forget(token: string): void { try { sessionStorage.removeItem(PORTAL_KEY(token)); } catch { /* storage blocked */ } },
  /** "Send me a new code": a fresh verification code by SMS (failed attempts carry over). */
  newCode: (token: string) => call<PortalCodeResponse>('POST', '/v1/portal/code', { headers: { 'X-Party-Token': token } }),
  /** The person's own documents (PO-4): upload and list. Never the main applicant's. */
  async upload(token: string, file: File, kind: string): Promise<DocumentView> {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return call<DocumentView>('POST', '/v1/portal/documents', { form, headers: portalHeaders(token) });
  },
  documents: (token: string) => call<DocumentView[]>('GET', '/v1/portal/documents', { headers: portalHeaders(token) }),
};
