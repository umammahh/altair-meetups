// The spec's multi-group case, on the seeded meetups: Riley is in both groups
// and has RSVP'd to "Saturday morning loop" only.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  as, closePools, DETAIL, type Detail, detailFor, NAMES, owner, SEEDED,
} from './helpers.ts';

after(closePools);

const EXACT = {
  saturday: ['North gate', '40.012046', '-99.984517'],
  weeknight: ['Front steps', '40.003318', '-99.979762'],
  riverside: ['Boathouse', '39.985239', '-100.009683'],
};

test('Riley sees all three meetups, but the exact point of only the one they RSVPd to', async () => {
  const saturday = await detailFor('riley', SEEDED.saturday);
  assert.deepEqual(saturday!.point, {
    place_name: 'North gate, Linden Park', lat: 40.012046, lng: -99.984517,
  });
  // Same group, no RSVP; and the other group, no RSVP.
  for (const id of [SEEDED.weeknight, SEEDED.riverside]) {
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
  const keys = ['saturday', 'weeknight', 'riverside'] as const;
  for (const name of NAMES) {
    const seen = await Promise.all(keys.map(async (key) => {
      const detail = await detailFor(name, SEEDED[key]);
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
    for (const key of ['saturday', 'weeknight', 'riverside'] as const) {
      for (const secret of EXACT[key]) {
        assert.equal(raw.includes(secret), mayKnow.has(SEEDED[key]), `${name}, ${key}: ${secret}`);
      }
    }
  }
});
