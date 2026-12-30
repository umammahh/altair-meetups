// The host: the creator, shown to the group without counting as an RSVP.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { endpoints, type MeetupDetail, meetupDetail, parseMeetupDetail } from '@altair/contract';
import pg from 'pg';
import { createApp } from '../server/src/app.ts';
import { createVerifier } from '../server/src/auth.ts';
import { createDb } from '../server/src/db.ts';
import {
  anonymous, as, cancelAs, cleanUp, DENIED, detailFor, givenMeetup, MAPLE, type Name, owner, RIVERSIDE,
  rsvpAs, serverAs, USER, whileOutOf, withdrawAs,
} from './helpers.ts';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const app = createApp({
  db: createDb(pool), verifyToken: createVerifier(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!),
});
after(async () => {
  await pool.end();
  await cleanUp();
});

const nameOf = async (name: Name) =>
  (await owner.query('select display_name from public.users where id = $1', [USER[name]])).rows[0].display_name;
const read = async (name: Name, id: string) => parseMeetupDetail(await detailFor(name, id));
/** A reply from the write server. Withdrawing with no RSVP changes nothing. */
async function reply(name: Name, id: string): Promise<MeetupDetail> {
  const token = (await (await as(name)).auth.getSession()).data.session!.access_token;
  const response = await app.request(endpoints.withdraw.path(id), {
    method: endpoints.withdraw.method, headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);
  return meetupDetail.parse(await response.json());
}

test('host: every member sees who created the meetup, and it adds no RSVP', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const host = { id: USER.avery, displayName: await nameOf('avery') };
  for (const name of ['avery', 'riley', 'sam'] as const) {
    const meetup = await read(name, id);
    assert.deepEqual(meetup.host, host, name);
    assert.deepEqual(meetup.attendees.map((a) => a.id), [USER.riley], name);
  }
  assert.deepEqual((await reply('sam', id)).host, host, 'the write server says the same');
  const { rows } = await owner.query('select user_id from public.rsvps where meetup_id = $1', [id]);
  assert.deepEqual(rows, [{ user_id: USER.riley }]);

  await cancelAs('avery', id);
  assert.deepEqual((await read('sam', id)).host, host, 'still shown after a cancel');
});

test('host: being shown reveals nothing more about the meeting point', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const meetup = await read('sam', id);
  assert.ok(meetup.host);
  assert.equal(meetup.location.kind, 'approximate');
});

test('host: a creator with an RSVP is an attendee too, and can withdraw it', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('avery', id);
  assert.deepEqual((await read('sam', id)).attendees.map((a) => a.id), [USER.avery]);
  assert.equal(await withdrawAs('avery', id), 1);
  const meetup = await read('sam', id);
  assert.equal(meetup.host?.id, USER.avery);
  assert.deepEqual(meetup.attendees, []);
});

test('host: outsiders cannot read it, not even by asking for it directly', async () => {
  const id = await givenMeetup('avery', MAPLE);
  for (const name of ['taylor', 'quinn'] as const) assert.equal(await detailFor(name, id), null, name);

  const { rows: [row] } = await owner.query('select * from public.meetups where id = $1', [id]);
  for (const name of ['taylor', 'quinn'] as const) {
    const { data, error } = await (await as(name)).rpc('host_name', { m: row });
    assert.ifError(error);
    assert.equal(data, null, name);
  }
  assert.equal((await anonymous.rpc('host_name', { m: row })).error?.code, DENIED);
});

test('host: a made-up row cannot be used to find out who is in a group', async () => {
  // Riley shares Maple with Avery. Is Avery in Riverside? Not Riley's to learn this way.
  const id = await givenMeetup('avery', MAPLE);
  const { rows: [row] } = await owner.query('select * from public.meetups where id = $1', [id]);
  const riley = await as('riley');
  const ask = async (m: object) => (await riley.rpc('host_name', { m })).data;
  assert.equal(await ask({ ...row, group_id: RIVERSIDE }), await ask(row), 'only the real meetup counts');
  assert.equal(await ask({ ...row, id: '00000000-0000-4000-8000-000000000000' }), null);
});

test('host: a creator who left the group is no longer shown, and the meetup still works', async () => {
  const id = await givenMeetup('riley', MAPLE);
  await rsvpAs('riley', id);
  await rsvpAs('sam', id);
  // Quinn knows Riley from Riverside, so could otherwise still read the name.
  await owner.query('insert into public.group_memberships (group_id, user_id) values ($1, $2)', [MAPLE, USER.quinn]);
  try {
    assert.equal((await read('quinn', id)).host?.id, USER.riley);
    await whileOutOf(MAPLE, 'riley', async () => {
      for (const name of ['jordan', 'sam', 'quinn'] as const) {
        for (const meetup of [await read(name, id), name === 'sam' ? null : await reply(name, id)]) {
          if (!meetup) continue;
          assert.equal(meetup.host, null, name);
          assert.deepEqual(meetup.attendees.map((a) => a.id), [USER.sam], name);
        }
      }
      assert.equal(await detailFor('riley', id), null, 'the creator lost access');
      assert.equal(await rsvpAs('jordan', id), 1, 'others can still RSVP');
    });
    const back = await read('sam', id);
    assert.equal(back.host?.id, USER.riley, 'shown again after rejoining');
    assert.ok(back.attendees.some((a) => a.id === USER.riley));
  } finally {
    await owner.query('delete from public.group_memberships where group_id = $1 and user_id = $2', [MAPLE, USER.quinn]);
  }
});

test('host: the write server role gets the name, never the home location', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const { rows } = await serverAs('sam', (db) =>
    db.query('select public.host_name(m) as host from public.meetups m where id = $1', [id]));
  assert.deepEqual(rows, [{ host: await nameOf('avery') }]);
});
