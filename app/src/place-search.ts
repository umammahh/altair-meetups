import { regionFor } from './map-region.ts';

type Region = ReturnType<typeof regionFor>;
export type Place = {
  /** Short, for the place name field: "Central Park". */
  name: string;
  /** Longer, so people can tell which one was found: "Central Park, New York, United States". */
  label: string;
  point: { latitude: number; longitude: number };
  region: Region;
};

// Photon refuses Android's default user agent, so say what this is. Nothing personal.
const USER_AGENT = 'dog-walk-meetups/1.0';
const TIMEOUT_MS = 10_000;
const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * Finds a place by name or address with Photon, a free OpenStreetMap search.
 * It is sent the typed text and nothing else: no account, group or location.
 * Returns null when nothing matches; throws when the search itself fails.
 */
export async function searchPlace(text: string, fetch = globalThis.fetch): Promise<Place | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://photon.komoot.io/api/?limit=1&lang=en&q=${encodeURIComponent(text.trim())}`,
      { signal: controller.signal, credentials: 'omit', headers: { 'User-Agent': USER_AGENT } },
    );
    if (!response.ok) throw new Error(`Search failed: ${response.status}`);
    return readPlace(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

function readPlace(json: any): Place | null {
  if (!Array.isArray(json?.features)) throw new Error('Unexpected search reply');
  const found = json.features[0];
  if (!found) return null;
  const [longitude, latitude] = found.geometry?.coordinates ?? [];
  if (!isNumber(latitude) || !isNumber(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('Unexpected search reply');
  }
  const p = found.properties ?? {};
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const label = [...new Set([p.name, street, p.city, p.state, p.country].filter(Boolean))].join(', ');
  const point = { latitude, longitude };

  // Centred on the pin. Photon gives a town or park its extent as
  // [west, north, east, south], so zoom out far enough to fit it.
  const region = regionFor(point);
  if (Array.isArray(p.extent) && p.extent.length === 4 && p.extent.every(isNumber)) {
    const [west, north, east, south] = p.extent as [number, number, number, number];
    const tall = Math.max(Math.abs(north - latitude), Math.abs(latitude - south)) * 2.2;
    const wide = Math.max(Math.abs(east - longitude), Math.abs(longitude - west)) * 2.2;
    region.latitudeDelta = Math.min(90, Math.max(region.latitudeDelta, tall));
    region.longitudeDelta = Math.min(180, Math.max(region.longitudeDelta, wide));
  }
  return { name: String(p.name || street || p.city || ''), label: label || 'a place', point, region };
}

/**
 * The place name after a search: fills an empty field, or replaces a name an
 * earlier search filled in. A name the person typed or edited is left alone.
 */
export const nameAfterSearch = (current: string, filledBySearch: string | null, found: string) =>
  current.trim() === '' || current === filledBySearch ? found : current;
