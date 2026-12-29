// The create form's own logic: start date and time, and the place search.
// The search tests use a stand-in, so running them never contacts Photon.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestStart } from '@altair/contract';
import { formatDate, formatTime } from '../app/src/format.ts';
import { nameAfterSearch, searchPlace } from '../app/src/place-search.ts';
import { startOfDay, startProblem, tomorrow, withDate, withTime } from '../app/src/start-time.ts';

const now = new Date(2026, 11, 30, 15, 20);

test('date and time are shown separately, like "Sat 2 Jan" and "9:00 AM"', () => {
  const start = new Date(2027, 0, 2, 9, 0);
  assert.equal(formatDate(start, now), 'Sat 2 Jan');
  assert.equal(formatTime(start), '9:00 AM');
});

test('picking a date keeps the time, and picking a time keeps the date', () => {
  const start = new Date(2027, 0, 31, 9, 15);
  assert.deepEqual(withDate(start, new Date(2027, 1, 28, 0, 0)), new Date(2027, 1, 28, 9, 15));
  assert.deepEqual(withTime(start, new Date(2026, 11, 30, 18, 45)), new Date(2027, 0, 31, 18, 45));
});

test('past starts: today is allowed only at a later time', () => {
  assert.deepEqual(startOfDay(now), new Date(2026, 11, 30));
  assert.equal(startProblem(new Date(2026, 11, 30, 15, 21), now), undefined);
  assert.match(startProblem(new Date(2026, 11, 30, 9, 0), now)!, /already passed/);
  assert.match(startProblem(now, now)!, /already passed/);
  assert.equal(startProblem(tomorrow(now), now), undefined);
  assert.deepEqual(tomorrow(new Date(2026, 11, 31, 23, 50)), new Date(2027, 0, 1, 23, 0));
});

test('a start can be up to a year ahead, and no further', () => {
  const last = latestStart(now);
  assert.equal(last.getTime(), new Date(2027, 11, 30, 15, 20).getTime());
  assert.equal(startProblem(last, now), undefined);
  assert.match(startProblem(new Date(last.getTime() + 60_000), now)!, /more than a year ahead/);
});

const answering = (body: unknown, status = 200) => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetch };
};
const feature = (coordinates: unknown, properties = {}) => ({ features: [{ geometry: { coordinates }, properties }] });

test('search: sends the typed text and a generic app name, and no sign-in or location', async () => {
  const { calls, fetch } = answering({ features: [] });
  await searchPlace('  Café & Park, 5th ', fetch);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0]!.url);
  assert.equal(url.origin, 'https://photon.komoot.io');
  assert.deepEqual(Object.fromEntries(url.searchParams), { limit: '1', lang: 'en', q: 'Café & Park, 5th' });
  assert.deepEqual(Object.keys(calls[0]!.init!).sort(), ['credentials', 'headers', 'signal']); // no body
  assert.deepEqual(calls[0]!.init!.headers, { 'User-Agent': 'dog-walk-meetups/1.0' });
  assert.equal(calls[0]!.init!.credentials, 'omit');
});

test('search: pins the place, the right way round, centred and zoomed to fit it', async () => {
  const park = await searchPlace('Central Park', answering(feature([-73.965, 40.782], {
    name: 'Central Park', city: 'New York', country: 'United States', extent: [-73.98, 40.8, -73.95, 40.76],
  })).fetch);
  assert.equal(park!.name, 'Central Park');
  assert.equal(park!.label, 'Central Park, New York, United States');
  assert.deepEqual(park!.point, { latitude: 40.782, longitude: -73.965 });
  assert.deepEqual([park!.region.latitude, park!.region.longitude], [40.782, -73.965]);
  assert.ok(park!.region.latitudeDelta >= 0.04 && park!.region.longitudeDelta >= 0.03);

  const house = await searchPlace('10 High St', answering(feature([-0.12, 51.5], {
    housenumber: '10', street: 'High Street', city: 'London',
  })).fetch);
  assert.equal(house!.name, '10 High Street');
  assert.equal(house!.label, '10 High Street, London');
});

test('search: fills an empty place name, and never overwrites one the person wrote', () => {
  assert.equal(nameAfterSearch('', null, 'Central Park'), 'Central Park');
  assert.equal(nameAfterSearch('  ', null, 'Central Park'), 'Central Park');
  assert.equal(nameAfterSearch('By the fountain', null, 'Central Park'), 'By the fountain');
  // A second search replaces the first one's name, so it can't name the wrong place.
  assert.equal(nameAfterSearch('Central Park', 'Central Park', 'Hyde Park'), 'Hyde Park');
  assert.equal(nameAfterSearch('Central Park, east side', 'Central Park', 'Hyde Park'), 'Central Park, east side');
});

test('search: nothing found is not the same as a failed search', async () => {
  assert.equal(await searchPlace('zzz', answering({ features: [] }).fetch), null);
  await assert.rejects(searchPlace('x', answering({ features: [] }, 429).fetch));
  await assert.rejects(searchPlace('x', answering({ message: 'oops' }).fetch));
  await assert.rejects(searchPlace('x', answering(feature([200, 95])).fetch));
  await assert.rejects(searchPlace('x', async () => { throw new TypeError('Network request failed'); }));
});
