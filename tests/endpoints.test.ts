import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  endpoints, errorResponse, latestStart, type MeetupDetail, meetupDetail, parseGroupMeetups,
  parseMeetupDetail, parseMyGroups, GROUP_MEETUPS_SELECT, MEETUP_DETAIL_SELECT, MY_GROUPS_SELECT,
} from '@altair/contract';
import pg from 'pg';
import { createApp } from '../server/src/app.ts';
import { createVerifier } from '../server/src/auth.ts';
import { createDb } from '../server/src/db.ts';
import {
  as, cleanUp, givenMeetup, MAPLE, NAMES, type Name, owner, POINT, RIVERSIDE, rsvpAs, SEEDED, track, USER,
} from './helpers.ts';

// Two connections for everyone, so requests constantly reuse each other's.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const verifyToken = createVerifier(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!);
const app = createApp({ db: createDb(pool), verifyToken });
after(async () => {
  await pool.end();
  await cleanUp();
});

const tokenFor = async (name: Name) =>
  (await (await as(name)).auth.getSession()).data.session!.access_token;

async function call(name: Name | null, method: string, path: string, body?: unknown) {
  const response = await app.request(path, {
    method,
    headers: {
      ...(name && { Authorization: `Bearer ${await tokenFor(name)}` }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: response.status, json: await response.json() };
}
const send = (name: Name | null, endpoint: Exclude<keyof typeof endpoints, 'createMeetup'>, id: string) =>
  call(name, endpoints[endpoint].method, endpoints[endpoint].path(id));

const ok = (r: { status: number; json: unknown }, status = 200): MeetupDetail => {
  assert.equal(r.status, status, JSON.stringify(r.json));
  return meetupDetail.parse(r.json);
};
const refused = (r: { status: number; json: unknown }, status: number, code: string) => {
  assert.equal(r.status, status, JSON.stringify(r.json));
  const { error } = errorResponse.parse(r.json);
  assert.equal(error.code, code);
  return error;
};

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();
const valid = () => ({
  groupId: MAPLE,
  title: 'Evening walk',
  startsAt: inAnHour(),
  meetingPoint: { placeName: POINT.place, lat: POINT.lat, lng: POINT.lng },
});
const create = (name: Name | null, body: unknown) => call(name, 'POST', endpoints.createMeetup.path(), body);

test('every endpoint needs a valid session', async () => {
  refused(await create(null, valid()), 401, 'unauthenticated');
  for (const endpoint of ['cancelMeetup', 'rsvp', 'withdraw'] as const) {
    refused(await send(null, endpoint, SEEDED.saturday), 401, 'unauthenticated');
  }
  const [header, , signature] = (await tokenFor('sam')).split('.');
  const claims = { sub: USER.avery, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 };
  const forged = `${header}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${signature}`;
  for (const token of [forged, 'nonsense', process.env.SUPABASE_PUBLISHABLE_KEY!]) {
    const response = await app.request(endpoints.rsvp.path(SEEDED.saturday), {
      method: 'PUT', headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(response.status, 401);
  }
});

test('create: returns the meetup, trimmed, created by the signed-in user', async () => {
  const meetup = ok(await create('sam', { ...valid(), title: '  Evening walk  ' }), 201);
  track(meetup.id);
  assert.equal(meetup.title, 'Evening walk');
  assert.equal(meetup.createdBy, USER.sam);
  assert.equal(meetup.status, 'scheduled');
  assert.deepEqual(meetup.attendees, []);
  assert.deepEqual(meetup.location, {
    kind: 'exact', placeName: POINT.place, lat: POINT.lat, lng: POINT.lng,
  });
});

test('create: invalid input is refused, naming the field', async () => {
  const good = valid();
  const cases: [string, unknown][] = [
    ['startsAt', { ...good, startsAt: new Date(Date.now() - 1000).toISOString() }],
    ['startsAt', { ...good, startsAt: new Date().toISOString() }],
    ['startsAt', { ...good, startsAt: 'tomorrow' }],
    ['startsAt', { ...good, startsAt: '2099-01-01T10:00:00' }], // no time zone
    ['title', { ...good, title: '   ' }],
    ['title', { ...good, title: '\u200b\u2060 \u3164' }], // only invisible characters
    ['title', { ...good, title: 'x'.repeat(81) }],
    ['title', { ...good, title: 'a\u0000b' }],
    ['title', { ...good, title: undefined }],
    ['groupId', { ...good, groupId: 'maple' }],
    ['meetingPoint.placeName', { ...good, meetingPoint: { ...good.meetingPoint, placeName: '' } }],
    ['meetingPoint.placeName', { ...good, meetingPoint: { ...good.meetingPoint, placeName: 'x'.repeat(121) } }],
    ['meetingPoint.placeName', { ...good, meetingPoint: { ...good.meetingPoint, placeName: '\u200d\ufe0f' } }],
    ['meetingPoint.lat', { ...good, meetingPoint: { ...good.meetingPoint, lat: 90.1 } }],
    ['meetingPoint.lng', { ...good, meetingPoint: { ...good.meetingPoint, lng: -181 } }],
    ['meetingPoint.lat', { ...good, meetingPoint: { ...good.meetingPoint, lat: '40' } }],
    ['meetingPoint', { ...good, meetingPoint: undefined }],
  ];
  for (const [path, body] of cases) {
    const error = refused(await create('sam', body), 400, 'invalid_input');
    assert.ok(error.fields?.some((f) => f.path === path), `${path}: ${JSON.stringify(error)}`);
  }
  refused(await create('sam', '{not json'), 400, 'invalid_input');
  refused(await create('sam', { ...good, title: 'x'.repeat(20_000) }), 400, 'invalid_input');
  const emoji = ok(await create('sam', { ...good, title: '🐕'.repeat(80) }), 201);
  track(emoji.id);
});

test('create: a start more than a year ahead is refused with a clear reason', async () => {
  const at = (ms: number) => new Date(latestStart().getTime() + ms).toISOString();
  const error = refused(await create('sam', { ...valid(), startsAt: at(60_000) }), 400, 'invalid_input');
  assert.deepEqual(error.fields, [{ path: 'startsAt', message: 'Start time can\'t be more than a year ahead' }]);
  track(ok(await create('sam', { ...valid(), startsAt: at(-60_000) }), 201).id);
});

test('create: a forged creator or status is refused, not ignored', async () => {
  for (const extra of [{ createdBy: USER.avery }, { created_by: USER.avery }, { status: 'cancelled' }]) {
    refused(await create('sam', { ...valid(), ...extra }), 400, 'invalid_input');
  }
});

test('create: someone else\'s group looks the same as one that does not exist', async () => {
  const other = await create('sam', { ...valid(), groupId: RIVERSIDE });
  const missing = await create('sam', { ...valid(), groupId: '00000000-0000-4000-8000-000000000000' });
  refused(other, 404, 'not_found');
  assert.deepEqual(other, missing);
});

test('RSVP and withdraw: the reply itself switches between area and exact spot', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const going = ok(await send('sam', 'rsvp', id));
  assert.equal(going.location.kind, 'exact');
  assert.deepEqual(going.attendees, [{ id: USER.sam, displayName: 'Sam Okafor' }]);
  assert.deepEqual(ok(await send('sam', 'rsvp', id)), going, 'twice is fine');

  const left = await send('sam', 'withdraw', id);
  assert.equal(ok(left).location.kind, 'approximate');
  assert.doesNotMatch(JSON.stringify(left.json), /Fountain|39\.999134|99\.999461/);
  ok(await send('sam', 'withdraw', id)); // twice is fine
});

test('RSVP: refused once cancelled or started; an existing RSVP can be repeated and withdrawn', async () => {
  const cancelled = await givenMeetup('avery', MAPLE);
  ok(await send('jordan', 'rsvp', cancelled));
  assert.equal(ok(await send('avery', 'cancelMeetup', cancelled)).status, 'cancelled');
  refused(await send('sam', 'rsvp', cancelled), 409, 'meetup_cancelled');
  assert.equal(ok(await send('jordan', 'rsvp', cancelled)).attendees.length, 1);
  assert.deepEqual(ok(await send('jordan', 'withdraw', cancelled)).attendees, []);
  refused(await send('jordan', 'rsvp', cancelled), 409, 'meetup_cancelled');

  const started = await givenMeetup('avery', MAPLE, '-1 minute');
  refused(await send('sam', 'rsvp', started), 409, 'meetup_started');
});

test('cancel: only the creator; cancelling twice is fine', async () => {
  const id = await givenMeetup('avery', MAPLE);
  refused(await send('sam', 'cancelMeetup', id), 403, 'not_creator');
  ok(await send('sam', 'rsvp', id)); // still open
  ok(await send('avery', 'cancelMeetup', id));
  assert.equal(ok(await send('avery', 'cancelMeetup', id)).status, 'cancelled');
});

test('outsiders get one identical reply, whatever the meetup\'s state', async () => {
  const open = await givenMeetup('avery', MAPLE);
  const cancelled = await givenMeetup('avery', MAPLE);
  ok(await send('avery', 'cancelMeetup', cancelled));
  const started = await givenMeetup('avery', MAPLE, '-1 hour');
  const missing = '00000000-0000-4000-8000-000000000000';
  for (const name of ['taylor', 'quinn'] as const) {
    const replies = new Set<string>();
    for (const endpoint of ['cancelMeetup', 'rsvp', 'withdraw'] as const) {
      for (const id of [open, cancelled, started, missing]) {
        const reply = await send(name, endpoint, id);
        refused(reply, 404, 'not_found');
        replies.add(JSON.stringify(reply));
      }
    }
    assert.equal(replies.size, 1, name);
  }
});

test('identity: 200 overlapping requests over two connections each act as their own user', async () => {
  const maple = await givenMeetup('avery', MAPLE);
  const river = await givenMeetup('morgan', RIVERSIDE);
  const groupsOf: Record<Name, string[]> = {
    avery: [maple], jordan: [maple], sam: [maple], riley: [maple, river],
    morgan: [river], casey: [river], quinn: [river], taylor: [],
  };
  await Promise.all(Array.from({ length: 200 }, async (_, i) => {
    const name = NAMES[i % NAMES.length]!;
    const id = i % 3 === 0 ? river : maple;
    const reply = await send(name, 'rsvp', id);
    if (groupsOf[name].includes(id)) {
      assert.ok(ok(reply).attendees.some((a) => a.id === USER[name]), name);
    } else {
      refused(reply, 404, 'not_found');
    }
  }));
  const { rows } = await owner.query(
    'select meetup_id, user_id from public.rsvps where meetup_id = any($1)', [[maple, river]]);
  const byId = Object.fromEntries(NAMES.map((n) => [USER[n], n]));
  for (const row of rows) {
    assert.ok(groupsOf[byId[row.user_id]!].includes(row.meetup_id), `stray RSVP by ${byId[row.user_id]}`);
  }
  assert.equal(rows.length, 8);
});

test('faults: the reply and the log never repeat database details', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const broken = createApp({
    verifyToken,
    db: {
      withUser: async () => {
        throw Object.assign(new Error('Failing row contains (40.012046)'), {
          code: '23514', detail: 'North gate, Linden Park, 40.012046',
        });
      },
    },
  });
  const response = await broken.request(endpoints.rsvp.path(SEEDED.saturday), {
    method: 'PUT', headers: { Authorization: `Bearer ${await tokenFor('sam')}` },
  });
  const text = await response.text();
  assert.equal(response.status, 500);
  assert.equal(errorResponse.parse(JSON.parse(text)).error.code, 'server_error');
  assert.equal(log.mock.callCount(), 1);
  assert.doesNotMatch(text + JSON.stringify(log.mock.calls[0]!.arguments), /40\.012|North gate/);
});

test('reads: the app\'s own queries fit the shared response schemas', async () => {
  const later = await givenMeetup('jordan', MAPLE, '3 days');
  const joined = await givenMeetup('avery', MAPLE, '2 days');
  const other = await givenMeetup('morgan', RIVERSIDE);
  await rsvpAs('riley', joined);
  const riley = await as('riley');
  const groups = parseMyGroups((await riley.from('groups').select(MY_GROUPS_SELECT)).data);
  assert.equal(groups.length, 2);
  const list = parseGroupMeetups((await riley.from('meetups')
    .select(GROUP_MEETUPS_SELECT).eq('group_id', MAPLE).eq('mine.user_id', USER.riley).order('starts_at')).data);
  assert.ok(list.findIndex((m) => m.id === joined) < list.findIndex((m) => m.id === later));
  for (const [id, kind] of [[joined, 'exact'], [other, 'approximate']] as const) {
    const { data } = await riley.from('meetups').select(MEETUP_DETAIL_SELECT).eq('id', id).single();
    assert.equal(parseMeetupDetail(data).location.kind, kind);
  }
});

test('response schemas refuse extra fields, such as a home location', async () => {
  const detail = ok(await send('riley', 'rsvp', await givenMeetup('avery', MAPLE)));
  assert.throws(() => meetupDetail.parse({ ...detail, homeLat: 40 }));
  assert.throws(() => meetupDetail.parse({
    ...detail, attendees: [{ ...detail.attendees[0], homeLat: 40 }],
  }));
  assert.throws(() => meetupDetail.parse({
    ...detail,
    location: { kind: 'approximate', centerLat: 40, centerLng: -100, radiusM: 750, placeName: 'North gate' },
  }));
});
