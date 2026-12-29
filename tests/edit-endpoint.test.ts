// Editing a meetup through the write server, as the app does.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  type EditMeetupRequest, endpoints, errorResponse, latestStart, type MeetupDetail, meetupDetail,
} from '@altair/contract';
import pg from 'pg';
import { createApp } from '../server/src/app.ts';
import { createVerifier } from '../server/src/auth.ts';
import { createDb } from '../server/src/db.ts';
import { as, cancelAs, cleanUp, givenMeetup, MAPLE, MOVED, type Name, owner, POINT, RIVERSIDE, rsvpAs, USER } from './helpers.ts';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const app = createApp({
  db: createDb(pool), verifyToken: createVerifier(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!),
});
after(async () => {
  await pool.end();
  await cleanUp();
});

async function send(name: Name | null, method: string, path: string, body?: unknown) {
  const token = name && (await (await as(name)).auth.getSession()).data.session!.access_token;
  const response = await app.request(path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: response.status, json: await response.json() };
}
const edit = (name: Name | null, id: string, body: EditMeetupRequest | object) =>
  send(name, endpoints.editMeetup.method, endpoints.editMeetup.path(id), body);
const ok = (r: { status: number; json: unknown }): MeetupDetail => {
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return meetupDetail.parse(r.json);
};
const refused = (r: { status: number; json: unknown }, status: number, code: string) => {
  assert.equal(r.status, status, JSON.stringify(r.json));
  const { error } = errorResponse.parse(r.json);
  assert.equal(error.code, code);
  return error;
};
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const movedPoint = { placeName: MOVED.place, lat: MOVED.lat, lng: MOVED.lng };
const stored = async (id: string) => (await owner.query(
  `select m.*, m.starts_at::text as start_text, p.place_name, p.lat, p.lng
   from public.meetups m join public.meetup_points p on p.meetup_id = m.id where m.id = $1`, [id])).rows[0];

test('edit: the creator changes the title, start and meeting point together', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const startsAt = inHours(72);
  const meetup = ok(await edit('avery', id, { title: '  Longer loop ', startsAt, meetingPoint: movedPoint }));
  assert.equal(meetup.title, 'Longer loop');
  assert.equal(meetup.startsAt, startsAt);
  assert.deepEqual(meetup.location, { kind: 'exact', ...movedPoint });
  assert.deepEqual([meetup.groupId, meetup.createdBy], [MAPLE, USER.avery]);
});

test('edit: changing one thing leaves the rest exactly as it was', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const before = await stored(id);
  ok(await edit('avery', id, { title: 'Only the title' }));
  assert.deepEqual(await stored(id), { ...before, title: 'Only the title' });
  ok(await edit('avery', id, { meetingPoint: movedPoint }));
  assert.deepEqual(await stored(id), {
    ...before, title: 'Only the title', place_name: MOVED.place, lat: MOVED.lat, lng: MOVED.lng,
  });
});

test('edit: refused for a member and an attendee; an outsider learns nothing', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const before = await stored(id);
  for (const name of ['sam', 'riley'] as const) refused(await edit(name, id, { title: 'Mine now' }), 403, 'not_creator');
  refused(await edit(null, id, { title: 'Mine now' }), 401, 'unauthenticated');
  const outsider = await edit('taylor', id, { title: 'Mine now' });
  refused(outsider, 404, 'not_found');
  assert.deepEqual(outsider, await edit('taylor', '00000000-0000-4000-8000-000000000000', { title: 'Mine now' }));
  assert.deepEqual(await stored(id), before);
});

test('edit: the same title and date rules as create, naming the field', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const before = await stored(id);
  const tooFar = new Date(latestStart().getTime() + 60_000).toISOString();
  for (const [path, body] of [
    ['title', { title: ' ' }], ['title', { title: '\u200b' }], ['title', { title: 'x'.repeat(81) }],
    ['startsAt', { startsAt: inHours(-1) }], ['startsAt', { startsAt: tooFar }], ['startsAt', { startsAt: null }],
    ['meetingPoint.placeName', { meetingPoint: { ...movedPoint, placeName: '' } }],
    ['meetingPoint.lat', { meetingPoint: { ...movedPoint, lat: 91 } }],
    ['', {}],
  ] as const) {
    const error = refused(await edit('avery', id, body), 400, 'invalid_input');
    assert.ok(error.fields?.some((f) => f.path === path), `${path}: ${JSON.stringify(error)}`);
  }
  // One bad field stops the whole edit.
  refused(await edit('avery', id, { title: 'Fine', startsAt: inHours(-1) }), 400, 'invalid_input');
  assert.deepEqual(await stored(id), before);
});

test('edit: the group, creator and status cannot be sent', async () => {
  const id = await givenMeetup('riley', MAPLE);
  for (const extra of [{ groupId: RIVERSIDE }, { createdBy: USER.sam }, { status: 'cancelled' }]) {
    refused(await edit('riley', id, { title: 'Fine', ...extra }), 400, 'invalid_input');
  }
  assert.equal((await stored(id)).title, 'Test walk');
});

test('edit: refused once cancelled or started, whatever is changed', async () => {
  const cancelled = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', cancelled);
  const started = await givenMeetup('avery', MAPLE, '-1 minute');
  for (const body of [{ title: 'Late' }, { startsAt: inHours(24) }, { meetingPoint: movedPoint }]) {
    refused(await edit('avery', cancelled, body), 409, 'meetup_cancelled');
    refused(await edit('avery', started, body), 409, 'meetup_started');
    // Not being the creator comes first, so nothing else is explained.
    refused(await edit('sam', cancelled, body), 403, 'not_creator');
  }
});

test('edit: moving the point moves the circle; people who haven\'t RSVPd still get only the circle', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const seenBySam = async () => ok(await send('sam', 'DELETE', endpoints.withdraw.path(id))); // not going: changes nothing
  const before = (await seenBySam()).location;
  ok(await edit('avery', id, { meetingPoint: movedPoint }));
  const after = await seenBySam();
  assert.equal(after.location.kind, 'approximate');
  assert.notDeepEqual(after.location, before);
  assert.doesNotMatch(JSON.stringify(after), /Bandstand|40\.021357|99\.976543/);
  assert.deepEqual(ok(await send('riley', 'PUT', endpoints.rsvp.path(id))).location, { kind: 'exact', ...movedPoint });
});

test('edit and cancel sent together: always ends cancelled, and the edit is all or nothing', async () => {
  for (let i = 0; i < 10; i++) {
    const id = await givenMeetup('avery', MAPLE);
    const requests = [
      () => edit('avery', id, { title: 'Edited', meetingPoint: movedPoint }),
      () => send('avery', 'POST', endpoints.cancelMeetup.path(id)),
    ];
    if (i % 2) requests.reverse();
    const replies = await Promise.all(requests.map((r) => r()));
    const edited = replies[i % 2 ? 1 : 0]!;
    if (edited.status !== 200) refused(edited, 409, 'meetup_cancelled');
    const row = await stored(id);
    assert.equal(row.status, 'cancelled');
    assert.deepEqual([row.title, row.lat], edited.status === 200 ? ['Edited', MOVED.lat] : ['Test walk', POINT.lat]);
  }
});
