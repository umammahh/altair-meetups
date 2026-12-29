// The spec's multi-group case: Riley is in both groups
// and has RSVP'd to "Saturday morning loop" only.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  as, cleanUp, DETAIL, type Detail, detailFor, givenMeetup, MAPLE, NAMES, owner, RIVERSIDE, rsvpAs,
} from './helpers.ts';

after(cleanUp);

// The same three meetups as the seed data, but made here, so using the app
// can't change the result. The places are this file's own, so finding one in a
// reply can only mean that meetup.
const POINTS = {
  saturday: { place: 'Test gate, Linden Park', lat: 40.012347, lng: -99.984816 },
  weeknight: { place: 'Test steps, Elm Avenue', lat: 40.003617, lng: -99.979463 },
  riverside: { place: 'Test boathouse, Riverside', lat: 39.985538, lng: -100.009384 },
};
const KEYS = ['saturday', 'weeknight', 'riverside'] as const;
const made = {} as Record<(typeof KEYS)[number], string>;
before(async () => {
  made.saturday = await givenMeetup('avery', MAPLE, '7 days', POINTS.saturday);
  made.weeknight = await givenMeetup('jordan', MAPLE, '10 days', POINTS.weeknight);
  made.riverside = await givenMeetup('morgan', RIVERSIDE, '8 days', POINTS.riverside);
  await rsvpAs('jordan', made.saturday);
  await rsvpAs('riley', made.saturday);
  await rsvpAs('casey', made.riverside);
});

test('Riley sees meetups from both groups, but the exact point of only the one they RSVPd to', async () => {
  const saturday = await detailFor('riley', made.saturday);
  assert.deepEqual(saturday!.point, {
    place_name: POINTS.saturday.place, lat: POINTS.saturday.lat, lng: POINTS.saturday.lng,
  });
  // Same group, no RSVP; and the other group, no RSVP.
  for (const id of [made.weeknight, made.riverside]) {
    const other = await detailFor('riley', id);
    assert.ok(other!.area);
    assert.equal(other!.point, null);
  }
});

test('map data: every user gets exactly what the spec\'s table allows', async () => {
  const expected = {
    //        saturday  weeknight riverside
    avery:  ['exact',  'area',   'none'],
    jordan: ['exact',  'exact',  'none'],
    sam:    ['area',   'area',   'none'],
    riley:  ['exact',  'area',   'area'],
    morgan: ['none',   'none',   'exact'],
    casey:  ['none',   'none',   'exact'],
    quinn:  ['none',   'none',   'area'],
    taylor: ['none',   'none',   'none'],
  };
  for (const name of NAMES) {
    const seen = await Promise.all(KEYS.map(async (key) => {
      const detail = await detailFor(name, made[key]);
      return detail === null ? 'none' : detail.point ? 'exact' : 'area';
    }));
    assert.deepEqual(seen, expected[name], name);
  }
});

test('raw responses: no hidden place, exact coordinate or home location anywhere', async () => {
  const homes = (await owner.query('select home_lat, home_lng from public.users')).rows
    .flatMap((r) => [String(r.home_lat), String(r.home_lng)]);
  assert.equal(homes.length, 16);

  for (const name of NAMES) {
    const client = await as(name);
    const responses = await Promise.all([
      client.from('meetups').select(DETAIL),
      client.from('meetup_points').select('*'),
      client.from('meetup_areas').select('*'),
      client.from('rsvps').select('*, user:users(id, display_name)'),
      client.from('groups').select('id, name'),
      client.from('users').select('id, display_name'),
    ]);
    for (const { error } of responses) assert.ifError(error);
    const raw = JSON.stringify(responses.map((r) => r.data));
    for (const home of homes) assert.ok(!raw.includes(home), `${name} can see home value ${home}`);

    const mayKnow = new Set(
      (responses[0]!.data as unknown as Detail[]).filter((m) => m.point).map((m) => m.id));
    for (const key of KEYS) {
      for (const secret of Object.values(POINTS[key]).map(String)) {
        assert.equal(raw.includes(secret), mayKnow.has(made[key]), `${name}, ${key}: ${secret}`);
      }
    }
  }
});
