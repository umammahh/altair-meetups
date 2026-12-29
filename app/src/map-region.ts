import type { MeetupLocation } from '@altair/contract';

const METRES_PER_DEGREE = 111_195;

type Point = { latitude: number; longitude: number };

/** The part of the map to show: the whole circle, or a close view of the pin. */
export function regionFor(location: MeetupLocation | Point) {
  const [latitude, longitude, metres] =
    'latitude' in location
      ? [location.latitude, location.longitude, 600]
      : location.kind === 'exact'
      ? [location.lat, location.lng, 600]
      : [location.centerLat, location.centerLng, location.radiusM * 2.6];
  const latitudeDelta = metres / METRES_PER_DEGREE;
  const shrink = Math.max(0.05, Math.cos((latitude * Math.PI) / 180));
  return { latitude, longitude, latitudeDelta, longitudeDelta: Math.min(360, latitudeDelta / shrink) };
}
