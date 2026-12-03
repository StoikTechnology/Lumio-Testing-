/**
 * VEHICLE DATA — search, rego and VIN lookups
 * ─────────────────────────────────────────────────────────────────────────────
 * Australian vehicle data comes from a licensed provider — RedBook (Automotive
 * Data Services), Glass's Guide (Glass's Information Services) or Blue Flag —
 * plus a registration/VIN service (e.g. Blue Flag, InfoAgent, CarHistory) and a
 * PPSR search for finance encumbrance. Provider keys must stay server-side, so
 * the app calls YOUR backend, which proxies the provider:
 *
 *   VITE_VEHICLE_API_URL       e.g. https://api.yourdomain.com.au/vehicles
 *   VITE_VEHICLE_PROVIDER      redbook | glass | blueflag   (shown as the data source)
 *
 * Contract (all JSON):
 *   GET {url}/search?q=hilux sr5&year=2023&limit=8   → { results: Vehicle[] }
 *   GET {url}/rego?state=QLD&plate=ABC123           → { vehicle: Vehicle, vin, regoStatus, regoExpiry, colour }
 *   GET {url}/vin/{vin}                             → { vehicle: Vehicle, vin, compliance }
 *   GET {url}/ppsr/{vin}                            → { encumbered: boolean, writtenOff: boolean, stolen: boolean, searchNumber }
 *   Vehicle = { id, year, make, model, badge, series, body, transmission, fuel, engine, drive }
 *
 * Without a URL the app uses a SAMPLE catalogue (real Australian makes, models,
 * badges and series codes; no prices or valuations) so the journey can be tested.
 */

import type { Vehicle } from '../types/journey';

/** A year as picked in a select or typed (number or numeric string). */
type NumLikeYear = number | string | null | undefined;

/** A vehicle in the sample catalogue (specs only). */
export type SampleVehicle = {
  id: string;
  year: number;
  make: string;
  model: string;
  badge: string;
  series: string;
  body: string;
  fuel: string;
  transmission: string;
  drive: string;
  engine: string;
};

/** Successful rego / VIN lookup. */
export type VehicleLookupResult = {
  ok: true;
  vehicle: Vehicle;
  vin: string;
  colour?: string;
  regoStatus?: string;
  regoExpiry?: string;
  compliance?: unknown;
  error?: undefined;
};
export interface LookupFailure {
  ok: false;
  error: string;
}
export type VehicleLookupResponse = VehicleLookupResult | LookupFailure;

export type PpsrResult = {
  ok: true;
  encumbered: boolean;
  writtenOff: boolean;
  stolen: boolean;
  searchNumber: string;
  error?: undefined;
};
export type PpsrResponse = PpsrResult | LookupFailure;

const URL = import.meta.env?.VITE_VEHICLE_API_URL;
const PROVIDER = import.meta.env?.VITE_VEHICLE_PROVIDER || 'redbook';
const PROVIDER_LABEL: Partial<Record<string, string>> = { redbook: 'RedBook', glass: "Glass's Guide", blueflag: 'Blue Flag' };

export const VEHICLE_SOURCE = URL ? (PROVIDER_LABEL[PROVIDER] ?? PROVIDER) : 'Sample catalogue';
export const VEHICLE_MODE = URL ? 'live' : 'demo';

/* ── Sample catalogue (specs only) ─────────────────────────────────────── */
const V = (make: string, model: string, series: string, years: number[], badges: string[], body: string, fuel: string, transmission: string, drive: string, engine: string): SampleVehicle[] =>
  years.flatMap(year => badges.map(badge => ({
    id: `${make}-${model}-${series}-${badge}-${year}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    year, make, model, badge, series, body, fuel, transmission, drive, engine,
  })));

const CATALOGUE: SampleVehicle[] = [
  ...V('Toyota', 'HiLux', 'GUN126R', [2021, 2022, 2023, 2024, 2025], ['Workmate', 'SR', 'SR5', 'Rogue'], 'Dual Cab Utility', 'Diesel', 'Automatic', '4x4', '2.8L 4cyl turbo diesel'),
  ...V('Toyota', 'RAV4', 'AXAH54R', [2022, 2023, 2024, 2025], ['GX', 'GXL', 'XSE', 'Cruiser', 'Edge'], 'SUV', 'Hybrid', 'CVT', 'AWD', '2.5L 4cyl hybrid'),
  ...V('Toyota', 'Corolla', 'ZWE211R', [2021, 2022, 2023, 2024], ['Ascent Sport', 'SX', 'ZR'], 'Hatchback', 'Hybrid', 'CVT', 'FWD', '1.8L 4cyl hybrid'),
  ...V('Toyota', 'LandCruiser', 'FJA300R', [2022, 2023, 2024, 2025], ['GX', 'GXL', 'VX', 'Sahara', 'GR Sport'], 'Wagon', 'Diesel', 'Automatic', '4x4', '3.3L V6 twin turbo diesel'),
  ...V('Ford', 'Ranger', 'PY', [2022, 2023, 2024, 2025], ['XL', 'XLS', 'XLT', 'Sport', 'Wildtrak', 'Raptor'], 'Dual Cab Utility', 'Diesel', 'Automatic', '4x4', '2.0L/3.0L turbo diesel'),
  ...V('Ford', 'Everest', 'UB', [2022, 2023, 2024, 2025], ['Ambiente', 'Trend', 'Sport', 'Platinum'], 'Wagon', 'Diesel', 'Automatic', '4x4', '2.0L/3.0L turbo diesel'),
  ...V('Mazda', 'CX-5', 'KF', [2021, 2022, 2023, 2024, 2025], ['Maxx', 'Maxx Sport', 'Touring', 'GT SP', 'Akera'], 'SUV', 'Petrol', 'Automatic', 'AWD', '2.5L 4cyl'),
  ...V('Mazda', 'BT-50', 'TF', [2021, 2022, 2023, 2024], ['XS', 'XT', 'GT', 'Thunder'], 'Dual Cab Utility', 'Diesel', 'Automatic', '4x4', '3.0L 4cyl turbo diesel'),
  ...V('Hyundai', 'i30', 'PD', [2021, 2022, 2023, 2024], ['i30', 'Active', 'Elite', 'N Line'], 'Hatchback', 'Petrol', 'Automatic', 'FWD', '2.0L 4cyl'),
  ...V('Hyundai', 'Tucson', 'NX4', [2021, 2022, 2023, 2024, 2025], ['Tucson', 'Elite', 'Highlander'], 'SUV', 'Petrol', 'Automatic', 'FWD', '2.0L 4cyl'),
  ...V('Kia', 'Sportage', 'NQ5', [2022, 2023, 2024, 2025], ['S', 'SX', 'SX+', 'GT-Line'], 'SUV', 'Petrol', 'Automatic', 'FWD', '2.0L 4cyl'),
  ...V('Mitsubishi', 'Triton', 'MV', [2024, 2025], ['GLX', 'GLX+', 'GLS', 'GSR'], 'Dual Cab Utility', 'Diesel', 'Automatic', '4x4', '2.4L 4cyl twin turbo diesel'),
  ...V('Isuzu', 'D-MAX', 'RG', [2021, 2022, 2023, 2024, 2025], ['SX', 'LS-M', 'LS-U', 'X-Terrain'], 'Dual Cab Utility', 'Diesel', 'Automatic', '4x4', '3.0L 4cyl turbo diesel'),
  ...V('Tesla', 'Model Y', '—', [2022, 2023, 2024, 2025], ['Rear Wheel Drive', 'Long Range', 'Performance'], 'SUV', 'Electric', 'Automatic', 'RWD/AWD', 'Electric'),
  ...V('BYD', 'Atto 3', '—', [2023, 2024, 2025], ['Standard Range', 'Extended Range'], 'SUV', 'Electric', 'Automatic', 'FWD', 'Electric'),
  ...V('Volkswagen', 'Amarok', 'NF', [2023, 2024, 2025], ['Core', 'Life', 'Style', 'PanAmericana', 'Aventura'], 'Dual Cab Utility', 'Diesel', 'Automatic', '4x4', '2.0L/3.0L turbo diesel'),
];

export const sampleMakes = (): string[] => [...new Set(CATALOGUE.map(v => v.make))].sort();
export const sampleModels = (make: string | undefined): string[] => [...new Set(CATALOGUE.filter(v => v.make === make).map(v => v.model))].sort();
export const sampleYears = (make: string | undefined, model: string | undefined): number[] => [...new Set(CATALOGUE.filter(v => v.make === make && v.model === model).map(v => v.year))].sort((a, b) => b - a);
export const sampleBadges = (make: string | undefined, model: string | undefined, year?: NumLikeYear): string[] => [...new Set(CATALOGUE.filter(v => v.make === make && v.model === model && (!year || v.year === Number(year))).map(v => v.badge))];
export const findSample = (make: string | undefined, model: string | undefined, year: NumLikeYear, badge: string | undefined): SampleVehicle | null => CATALOGUE.find(v => v.make === make && v.model === model && v.year === Number(year) && v.badge === badge) ?? null;
export const sampleSeries = (make: string | undefined, model: string | undefined): string[] => [...new Set(CATALOGUE.filter(v => v.make === make && v.model === model).map(v => v.series))];

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${URL}${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`We couldn't reach the vehicle database (error ${res.status})`);
  return res.json() as Promise<T>;
}

/** Typeahead search ("2023 hilux sr5"). Resolves Vehicle[]. */
export async function searchVehicles(query: unknown, limit = 8): Promise<(Vehicle | SampleVehicle)[]> {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return [];
  if (URL) {
    const year = q.match(/\b(19|20)\d{2}\b/)?.[0];
    const d = await getJson<{ results?: Vehicle[] }>(`/search?q=${encodeURIComponent(q)}${year ? `&year=${year}` : ''}&limit=${limit}`);
    return d.results || [];
  }
  await wait(120);
  const tokens = q.split(/\s+/);
  return CATALOGUE
    .filter(v => {
      const hay = `${v.year} ${v.make} ${v.model} ${v.badge} ${v.series} ${v.body} ${v.fuel}`.toLowerCase();
      return tokens.every(t => hay.includes(t));
    })
    .sort((a, b) => b.year - a.year)
    .slice(0, limit);
}

/* ── VIN ───────────────────────────────────────────────────────────────── */
const VIN_MAP: Partial<Record<string, number>> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
export const cleanVin = (v: unknown): string => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** 17 characters, no I, O or Q. (The North-American check digit is not used on Australian VINs.) */
export function isValidVin(v: unknown): boolean { return /^[A-HJ-NPR-Z0-9]{17}$/.test(cleanVin(v)); }
const hashOf = (s: string): number => [...s].reduce((h, c) => (h * 31 + ((VIN_MAP[c] ?? Number(c)) || 0) + c.charCodeAt(0)) >>> 0, 7);

/** Deterministic sample result so the same plate/VIN always returns the same vehicle. */
function sampleLookup(key: string, used = true): { vehicle: SampleVehicle; vin: string; colour: string } {
  const pool = CATALOGUE.filter(v => (used ? v.year <= 2024 : true));
  const v = pool[hashOf(key) % pool.length];
  const vin = isValidVin(key) ? cleanVin(key) : `MR0${'ABCDEFGHJKLMNPRSTUVWXYZ'[hashOf(key) % 23]}${String(hashOf(key)).padStart(13, '0').slice(0, 13)}`;
  return { vehicle: v, vin, colour: ['White', 'Silver', 'Grey', 'Black', 'Blue', 'Red'][hashOf(key) % 6] };
}

/** Rego lookup. Resolves { ok, vehicle?, vin?, regoStatus?, regoExpiry?, colour?, error? } */
export async function lookupRego(state: string, plate: unknown): Promise<VehicleLookupResponse> {
  const p = String(plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!state || p.length < 2) return { ok: false, error: 'Choose a state and enter the registration number.' };
  if (URL) {
    try { return { ok: true, ...(await getJson<Omit<VehicleLookupResult, 'ok'>>(`/rego?state=${state}&plate=${p}`)) }; }
    catch (e) { return { ok: false, error: `${(e as Error).message}. Try the VIN, or search the make and model.` }; }
  }
  await wait(900);
  const s = sampleLookup(`${state}${p}`);
  const expiry = new Date(); expiry.setMonth(expiry.getMonth() + 1 + (hashOf(p) % 11));
  return { ok: true, ...s, regoStatus: 'Current', regoExpiry: expiry.toISOString().slice(0, 10) };
}

/** VIN lookup. Resolves { ok, vehicle?, vin?, error? } */
export async function lookupVin(vin: unknown): Promise<VehicleLookupResponse> {
  const v = cleanVin(vin);
  if (!isValidVin(v)) return { ok: false, error: "A VIN has 17 letters and numbers, and never uses I, O or Q. You'll find it on the rego papers or compliance plate." };
  if (URL) {
    try { return { ok: true, ...(await getJson<Omit<VehicleLookupResult, 'ok'>>(`/vin/${v}`)) }; }
    catch (e) { return { ok: false, error: `${(e as Error).message}. Search the make and model instead.` }; }
  }
  await wait(900);
  return { ok: true, ...sampleLookup(v), vin: v };
}

/**
 * PPSR (finance encumbrance, write-off, stolen). Sample rule: VINs/plates whose
 * last character is X or 9 return "encumbered" so the flow can be tested.
 */
export async function checkPpsr(vin: string, keyForDemo = ''): Promise<PpsrResponse> {
  if (URL) {
    try { return { ok: true, ...(await getJson<Omit<PpsrResult, 'ok'>>(`/ppsr/${cleanVin(vin)}`)) }; }
    catch (e) { return { ok: false, error: (e as Error).message }; }
  }
  await wait(500);
  const last = (keyForDemo || vin).slice(-1);
  return { ok: true, encumbered: last === 'X' || last === '9', writtenOff: false, stolen: false, searchNumber: `SAMPLE-${String(hashOf(vin)).slice(0, 8)}` };
}

export const describeVehicle = (v: Vehicle | SampleVehicle | null | undefined): string => (v ? [v.year, v.make, v.model, v.badge !== v.model ? v.badge : null, v.series && v.series !== '—' ? v.series : null].filter(Boolean).join(' ') : '');
