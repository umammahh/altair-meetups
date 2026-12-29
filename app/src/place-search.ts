import { regionFor } from './map-region.ts';

type Region = ReturnType<typeof regionFor>;
export type Place = { name: string; region: Region };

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
      { signal: controller.signal, credentials: 'omit' },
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
  const name = [...new Set([p.name, street, p.city, p.state, p.country].filter(Boolean))].join(', ');

  const region = regionFor({ latitude, longitude });
  // Photon gives a town or park its extent as [west, north, east, south].
  if (Array.isArray(p.extent) && p.extent.length === 4 && p.extent.every(isNumber)) {
    const [west, north, east, south] = p.extent as [number, number, number, number];
    if (east > west && north > south) {
      region.latitude = (north + south) / 2;
      region.longitude = (west + east) / 2;
      region.latitudeDelta = Math.max(region.latitudeDelta, (north - south) * 1.2);
      region.longitudeDelta = Math.max(region.longitudeDelta, (east - west) * 1.2);
    }
  }
  return { name: name || 'the place found', region };
}
