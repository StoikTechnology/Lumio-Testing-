/**
 * ADDRESS LOOKUP — Google Places Autocomplete (Places API "New")
 * ─────────────────────────────────────────────────────────────────────────────
 * Set VITE_GOOGLE_MAPS_API_KEY (browser key restricted to your domains, with
 * "Places API (New)" and "Maps JavaScript API" enabled). Suggestions are limited
 * to Australia and use a session token so each lookup is billed as one session.
 *
 * Without a key the preview falls back to OpenStreetMap Nominatim (labelled as
 * such) so the journey still works.
 */
/* ── Minimal Google Maps JS (Places API "New") surface used here ────────── */
interface GoogleFormattableText { text: string }
interface GoogleAddressComponent { types: string[]; shortText: string | null; longText: string | null }
interface GooglePlace {
  fetchFields(request: { fields: string[] }): Promise<unknown>;
  addressComponents?: GoogleAddressComponent[] | null;
  location?: { lat(): number; lng(): number } | null;
  formattedAddress?: string | null;
}
interface GooglePlacePrediction {
  placeId: string;
  text: GoogleFormattableText;
  mainText?: GoogleFormattableText | null;
  secondaryText?: GoogleFormattableText | null;
  toPlace(): GooglePlace;
}
type GoogleSessionToken = object;
interface GoogleAutocompleteRequest {
  input: string;
  includedRegionCodes: string[];
  includedPrimaryTypes: string[];
  sessionToken: GoogleSessionToken | null;
  language: string;
}
interface GooglePlacesLibrary {
  AutocompleteSessionToken: new () => GoogleSessionToken;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: GoogleAutocompleteRequest): Promise<{ suggestions: { placePrediction: GooglePlacePrediction | null }[] }>;
  };
}

declare global {
  interface Window {
    google?: { maps?: { importLibrary?: (name: 'places') => Promise<GooglePlacesLibrary> } };
    __ulMapsReady?: () => void;
  }
}

/** OpenStreetMap Nominatim search result (fields used). */
interface OsmResult {
  place_id: number | string;
  display_name: string;
  lat?: string;
  lon?: string;
  address?: Partial<Record<string, string>>;
}

/** One autocomplete suggestion. */
export interface AddressSuggestion {
  id: string;
  text: string;
  secondary: string;
  full: string;
  _raw?: GooglePlacePrediction;
  _osm?: OsmResult;
}

/** Full, structured address for a chosen suggestion. */
export interface ResolvedAddress {
  unit: string;
  street: string;
  suburb: string;
  state: string;
  postcode: string;
  placeId: string;
  lat: number | undefined;
  lng: number | undefined;
  formatted: string | null | undefined;
}

const KEY = import.meta.env?.VITE_GOOGLE_MAPS_API_KEY;
/** Shown under the address search. Never says "preview" to customers (DS-5). */
export const ADDRESS_PROVIDER = KEY ? 'Google' : 'OpenStreetMap';

let loader: Promise<void> | null = null;
function loadGoogle(): Promise<void> {
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&loading=async&libraries=places&callback=__ulMapsReady`;
    s.async = true;
    window.__ulMapsReady = () => resolve();
    s.onerror = () => { loader = null; reject(new Error("We couldn't load the address search")); };
    document.head.appendChild(s);
  });
  return loader;
}

let session: GoogleSessionToken | null = null;
async function places(): Promise<GooglePlacesLibrary> {
  await loadGoogle();
  const lib = await window.google!.maps!.importLibrary!('places');
  if (!session) session = new lib.AutocompleteSessionToken();
  return lib;
}

/** Suggestions for typed text. Resolves [{ id, text, secondary, _raw }]. */
export async function suggestAddresses(input: unknown, signal?: AbortSignal): Promise<AddressSuggestion[]> {
  const q = String(input || '').trim();
  if (q.length < 3) return [];
  if (KEY) {
    const lib = await places();
    const { suggestions } = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: q, includedRegionCodes: ['au'], includedPrimaryTypes: ['street_address', 'premise', 'subpremise', 'route'], sessionToken: session, language: 'en-AU',
    });
    return suggestions.flatMap(s => (s.placePrediction ? [s.placePrediction] : [])).map(p => ({
      id: p.placeId,
      text: p.mainText?.text ?? p.text.text,
      secondary: p.secondaryText?.text ?? '',
      full: p.text.text,
      _raw: p,
    }));
  }
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=au&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`We couldn't search for that address (error ${res.status})`);
  const data: unknown = await res.json();
  return (Array.isArray(data) ? data as OsmResult[] : []).map(d => ({ id: String(d.place_id), text: d.display_name, secondary: '', full: d.display_name, _osm: d }));
}

const STATE_ABBR: Partial<Record<string, string>> = { 'New South Wales': 'NSW', Victoria: 'VIC', Queensland: 'QLD', 'Western Australia': 'WA', 'South Australia': 'SA', Tasmania: 'TAS', 'Australian Capital Territory': 'ACT', 'Northern Territory': 'NT' };

/** Full, structured address for a chosen suggestion. Resolves { formatted, unit, street, suburb, state, postcode, placeId, lat, lng }. */
export async function resolveAddress(s: AddressSuggestion): Promise<ResolvedAddress> {
  if (s._raw) {
    const place = s._raw.toPlace();
    await place.fetchFields({ fields: ['formattedAddress', 'addressComponents', 'location'] });
    session = null;                                  // end the billing session
    const get = (t: string, short = true): string => place.addressComponents?.find(c => c.types.includes(t))?.[short ? 'shortText' : 'longText'] ?? '';
    const street = [get('street_number'), get('route', false)].filter(Boolean).join(' ');
    const out = {
      unit: get('subpremise'), street, suburb: get('locality', false) || get('sublocality', false),
      state: get('administrative_area_level_1'), postcode: get('postal_code'),
      placeId: s.id, lat: place.location?.lat(), lng: place.location?.lng(),
    };
    return { ...out, formatted: [out.unit ? `${out.unit}/${street}` : street, `${out.suburb} ${out.state} ${out.postcode}`.trim()].filter(Boolean).join(', ') || place.formattedAddress };
  }
  const a = s._osm?.address ?? {};
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const suburb = a.suburb || a.town || a.city || a.village || '';
  const state = (a.state === undefined ? undefined : STATE_ABBR[a.state]) ?? a.state ?? '';
  const out = { unit: '', street, suburb, state, postcode: a.postcode || '', placeId: s.id, lat: Number(s._osm?.lat), lng: Number(s._osm?.lon) };
  return { ...out, formatted: street && suburb ? `${street}, ${suburb} ${state} ${out.postcode}`.trim() : s.full };
}
