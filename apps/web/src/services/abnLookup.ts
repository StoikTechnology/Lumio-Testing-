/**
 * ABN LOOKUP — Australian Business Register (ABR) web services
 * ─────────────────────────────────────────────────────────────────────────────
 * Live mode: set VITE_ABR_GUID to the GUID issued free by the ABR
 * (https://abr.business.gov.au/Tools/WebServices). Calls the JSON(P) endpoints:
 *   AbnDetails.aspx?abn=…   MatchingNames.aspx?name=…
 * Demo mode (no GUID): a small register of FICTIONAL businesses with
 * checksum-valid ABNs so the journey can be tested end to end.
 *
 * Director lookup is NOT part of the ABR. Company officeholders come from an
 * ASIC company extract via an information broker (e.g. Equifax, illion,
 * CreditorWatch, InfoTrack). Set VITE_DIRECTOR_LOOKUP_URL to your backend that
 * proxies one of them: GET {url}?acn=… → { directors: [{ name, role, appointed, dob? }] }.
 */
import { IS_DEMO } from '../constants/env';

/** One entity in the (demo or live) register, before normalising. */
interface RegisterRecord {
  abn: string;
  acn?: string;
  entityName: string;
  entityType: string;
  structure: string;
  status: string;
  abnFrom: string;
  gstFrom?: string;
  state: string;
  postcode: string;
  businessNames?: string[];
  trustName?: string;
}

/** A company officeholder / proprietor. */
export interface OfficeHolder {
  name: string;
  role: string;
  appointed?: string;
  shareholding?: number;
  dob?: string;
}

/** Normalised ABN lookup result. */
export interface AbnResult {
  abn: string;
  acn: string;
  entityName: string;
  entityType: string;
  structure: string;
  status: string;
  abnFrom: string;
  gstFrom: string;
  gstRegistered: boolean;
  state: string;
  postcode: string;
  businessNames: string[];
  trustName: string;
  source: string;
}

export type AbnLookupResponse = { ok: true; result: AbnResult; error?: undefined } | { ok: false; error: string; result?: undefined };

export interface BusinessNameMatch {
  abn: string;
  name: string;
  state: string;
  postcode: string;
  status: string;
}

export type DirectorLookupResponse =
  | { ok: true; directors: OfficeHolder[]; source: string; error?: undefined }
  | { ok: false; error: string; directors?: undefined; source?: undefined };

/** ABR AbnDetails.aspx JSON(P) payload (fields used). */
interface AbrDetails {
  Message?: string;
  Abn: string;
  Acn: string;
  EntityName: string;
  EntityTypeName: string;
  EntityTypeCode: string;
  AbnStatus: string;
  AbnStatusEffectiveFrom: string;
  Gst?: string | null;
  AddressState: string;
  AddressPostcode: string;
  BusinessName?: string[];
}

/** ABR MatchingNames.aspx JSON(P) payload (fields used). */
interface AbrMatchingNames {
  Names?: { Abn: string; Name: string; State: string; Postcode: string; AbnStatus: string }[];
}

declare global {
  interface Window {
    [abrCallback: `abrcb_${string}`]: ((data: unknown) => void) | undefined;
  }
}

const GUID = import.meta.env?.VITE_ABR_GUID;
const DIRECTOR_URL = import.meta.env?.VITE_DIRECTOR_LOOKUP_URL;
const ABR = 'https://abr.business.gov.au/json';

/* ── Checksums ─────────────────────────────────────────────────────────── */
const ABN_W = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
export const cleanNumber = (v: unknown): string => String(v || '').replace(/\D/g, '');
export function isValidAbn(v: unknown): boolean {
  const d = cleanNumber(v).split('').map(Number);
  if (d.length !== 11) return false;
  d[0] -= 1;
  return d.reduce((s, x, i) => s + x * ABN_W[i], 0) % 89 === 0;
}
export function isValidAcn(v: unknown): boolean {
  const d = cleanNumber(v).split('').map(Number);
  if (d.length !== 9) return false;
  const s = d.slice(0, 8).reduce((t, x, i) => t + x * (8 - i), 0);
  return (10 - (s % 10)) % 10 === d[8];
}
export const formatAbn = (v: unknown): string => cleanNumber(v).replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4');
export const formatAcn = (v: unknown): string => cleanNumber(v).replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');

/* ── Demo register (fictional) ─────────────────────────────────────────── */
const DEMO: (RegisterRecord & { businessNames: string[]; directors: OfficeHolder[] })[] = [
  {
    abn: '10612345678', acn: '612345678', entityName: 'HARBOURLINE LOGISTICS PTY LTD', entityType: 'Australian Private Company',
    structure: 'company', status: 'Active', abnFrom: '2019-03-14', gstFrom: '2019-04-01', state: 'QLD', postcode: '4008',
    businessNames: ['Harbourline Freight', 'Harbourline Logistics'],
    directors: [
      { name: 'Jane Smith', role: 'Director', appointed: '2019-03-14', shareholding: 60 },
      { name: 'Michael Chen', role: 'Director', appointed: '2020-07-01', shareholding: 40 },
    ],
  },
  {
    abn: '90709876540', acn: '709876540', entityName: 'GREENFIELD EARTHWORKS PTY LTD', entityType: 'Australian Private Company',
    structure: 'company', status: 'Active', abnFrom: '2024-11-04', gstFrom: '2024-12-01', state: 'NSW', postcode: '2340',
    businessNames: ['Greenfield Earthworks'],
    directors: [
      { name: 'Priya Patel', role: 'Director', appointed: '2024-11-04', shareholding: 50 },
      { name: 'Tom Walsh', role: 'Director', appointed: '2024-11-04', shareholding: 50 },
      { name: 'Ana Rossi', role: 'Secretary', appointed: '2025-02-12', shareholding: 0 },
    ],
  },
  {
    abn: '71424242428', acn: '424242428', entityName: 'BRIGHTWAVE HOLDINGS PTY LTD', entityType: 'Australian Private Company',
    structure: 'trust', status: 'Active', abnFrom: '2016-08-22', gstFrom: '2016-08-22', state: 'VIC', postcode: '3121',
    businessNames: ['Brightwave Dental'], trustName: 'THE BRIGHTWAVE FAMILY TRUST',
    directors: [{ name: 'Daniel Okafor', role: 'Director', appointed: '2016-08-22', shareholding: 100 }],
  },
  {
    abn: '62555000111', acn: '', entityName: 'NGUYEN, LINH', entityType: 'Individual/Sole Trader',
    structure: 'sole', status: 'Active', abnFrom: '2021-05-10', gstFrom: '', state: 'WA', postcode: '6155',
    businessNames: ['Linh Nguyen Electrical'],
    directors: [{ name: 'Linh Nguyen', role: 'Proprietor', appointed: '2021-05-10', shareholding: 100 }],
  },
];

const toResult = (r: RegisterRecord, source: string): AbnResult => ({
  abn: r.abn, acn: r.acn || '', entityName: r.entityName, entityType: r.entityType, structure: r.structure,
  status: r.status, abnFrom: r.abnFrom, gstFrom: r.gstFrom || '', gstRegistered: !!r.gstFrom,
  state: r.state, postcode: r.postcode, businessNames: r.businessNames || [], trustName: r.trustName || '',
  source,
});

/* ── JSONP helper (ABR endpoints are JSONP) ────────────────────────────── */
function jsonp<T>(url: string, timeoutMs = 8000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cb = `abrcb_${Date.now()}_${Math.round(Math.random() * 1e6)}` as const;
    const el = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); reject(new Error('The Australian Business Register is taking too long to respond')); }, timeoutMs);
    function cleanup() { clearTimeout(timer); delete window[cb]; el.remove(); }
    window[cb] = (data) => { cleanup(); resolve(data as T); };
    el.src = `${url}&callback=${cb}`;
    el.onerror = () => { cleanup(); reject(new Error("We couldn't reach the Australian Business Register")); };
    document.head.appendChild(el);
  });
}

const ENTITY_STRUCTURE = (code = '', name = '') => {
  const s = `${code} ${name}`.toLowerCase();
  if (/ind|sole/.test(s)) return 'sole';
  if (/trust/.test(s)) return 'trust';
  if (/partner/.test(s)) return 'partnership';
  return 'company';
};

/** Look up one ABN. Resolves { ok, result?, error? }. */
export async function lookupAbn(abn: unknown): Promise<AbnLookupResponse> {
  const n = cleanNumber(abn);
  if (!isValidAbn(n)) return { ok: false, error: "That doesn't look like a valid ABN. Check the 11 digits and try again." };
  if (GUID) {
    try {
      const d = await jsonp<AbrDetails>(`${ABR}/AbnDetails.aspx?abn=${n}&guid=${encodeURIComponent(GUID)}`);
      if (d.Message) return { ok: false, error: d.Message };
      return {
        ok: true,
        result: toResult({
          abn: d.Abn, acn: d.Acn, entityName: d.EntityName, entityType: d.EntityTypeName,
          structure: ENTITY_STRUCTURE(d.EntityTypeCode, d.EntityTypeName), status: d.AbnStatus,
          abnFrom: d.AbnStatusEffectiveFrom, gstFrom: d.Gst || '', state: d.AddressState, postcode: d.AddressPostcode,
          businessNames: d.BusinessName || [],
        }, 'ABR'),
      };
    } catch (e) {
      return { ok: false, error: `${(e as Error).message}. Try again, or enter your business details yourself.` };
    }
  }
  const r = DEMO.find(x => x.abn === n);
  return r ? { ok: true, result: toResult(r, 'Demo register') }
    : { ok: false, error: IS_DEMO ? "We couldn't find that ABN in the demo register. Enter your business details yourself." : "We couldn't find that ABN. Enter your business details yourself and we'll check them for you." };
}

/** Search by business name. Resolves [{ abn, name, state, postcode, status }]. */
export async function searchBusinessName(name: unknown): Promise<BusinessNameMatch[]> {
  const q = String(name || '').trim();
  if (q.length < 3) return [];
  if (GUID) {
    try {
      const d = await jsonp<AbrMatchingNames>(`${ABR}/MatchingNames.aspx?name=${encodeURIComponent(q)}&maxResults=8&guid=${encodeURIComponent(GUID)}`);
      return (d.Names || []).map(x => ({ abn: x.Abn, name: x.Name, state: x.State, postcode: x.Postcode, status: x.AbnStatus }));
    } catch { return []; }
  }
  const ql = q.toLowerCase();
  return DEMO.filter(x => x.entityName.toLowerCase().includes(ql) || x.businessNames.some(b => b.toLowerCase().includes(ql)))
    .map(x => ({ abn: x.abn, name: x.businessNames[0] || x.entityName, state: x.state, postcode: x.postcode, status: x.status }));
}

/** Company officeholders (directors) by ACN. Resolves { ok, directors?, source?, error? }. */
export async function lookupDirectors(acn: unknown): Promise<DirectorLookupResponse> {
  const n = cleanNumber(acn);
  if (!isValidAcn(n)) return { ok: false, error: 'Enter your 9 digit ACN to look up your directors.' };
  if (DIRECTOR_URL) {
    try {
      const res = await fetch(`${DIRECTOR_URL}?acn=${n}`);
      if (!res.ok) throw new Error(`Director lookup returned ${res.status}`);
      const json = await res.json() as { directors?: OfficeHolder[] };
      return { ok: true, directors: json.directors || [], source: 'ASIC extract' };
    } catch { return { ok: false, error: "We couldn't look up your directors right now. Add them yourself below." }; }
  }
  const r = DEMO.find(x => x.acn === n);
  return r ? { ok: true, directors: r.directors, source: 'Demo register' }
    : { ok: false, error: IS_DEMO ? "We couldn't find any directors in the demo register. Add them yourself below." : "We couldn't find the directors. Add them yourself below." };
}

/** Sole traders / demo entities: proprietor or directors from an ABN record. */
export function demoPeopleForAbn(abn: unknown): OfficeHolder[] {
  return DEMO.find(x => x.abn === cleanNumber(abn))?.directors ?? [];
}

export const LOOKUP_MODE = { abn: GUID ? 'live' : 'demo', directors: DIRECTOR_URL ? 'live' : 'demo' };

/** Months between an ISO date and now. */
export function monthsSince(iso: string | Date | null | undefined, now = new Date()): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth()));
}
