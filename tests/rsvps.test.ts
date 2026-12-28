import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  actAs, anonymous, as, cancelAs, cleanUp, DENIED, detailFor, givenMeetup, MAPLE, type Name,
  owner, POINT, RIVERSIDE, rsvpAs, server, serverAs, USER, withdrawAs,
} from './helpers.ts';

after(cleanUp);

const CANCELLED = 'MT001';
const STARTED = 'MT002';
const attendees = async (id: string) =>
  (await owner.query('select user_id from public.rsvps where meetup_id = $1 order by 1', [id]))
    .rows.map((r) => r.user_id);
const ownerRsvp = (name: Name, id: string) =>
  owner.query('insert into public.rsvps (meetup_id, user_id) values ($1, $2)', [id, USER[name]]);

test('RSVP: a member can, twice leaves one, even at the same moment', async () => {
  const id = await givenMeetup('avery', MAPLE);
  assert.equal(await rsvpAs('sam', id), 1);
  assert.equal(await rsvpAs('sam', id), 0);
  await Promise.all([rsvpAs('riley', id), rsvpAs('riley', id)]);
  assert.deepEqual(await attendees(id), [USER.sam, USER.riley]);
});

test('RSVP: an outsider gets the same refusal as for a meetup that does not exist', async () => {
  const open = await givenMeetup('avery', MAPLE);
  const cancelled = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', cancelled);
  const started = await givenMeetup('avery', MAPLE, '-1 hour');
  const messages = new Set<string>();
  for (const id of [open, cancelled, started, '00000000-0000-4000-8000-000000000000']) {
    await assert.rejects(rsvpAs('taylor', id), (e: Error & { code: string }) => {
      messages.add(`${e.code} ${e.message}`);
      return e.code === DENIED;
    });
  }
  assert.equal(messages.size, 1);
});

test('RSVP: nobody can RSVP for someone else', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await assert.rejects(
    serverAs('sam', (db) => db.query(
      'insert into public.rsvps (meetup_id, user_id) values ($1, $2)', [id, USER.jordan])),
    { code: DENIED },
  );
});

test('RSVP: refused once cancelled', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', id);
  await assert.rejects(rsvpAs('sam', id), { code: CANCELLED });
  assert.deepEqual(await attendees(id), []);
});

test('RSVP: refused once started', async () => {
  const id = await givenMeetup('avery', MAPLE, '-1 second');
  await assert.rejects(rsvpAs('sam', id), { code: STARTED });
});

test('withdraw: works while open, after a cancel, and after the start', async () => {
  const open = await givenMeetup('avery', MAPLE);
  const cancelled = await givenMeetup('avery', MAPLE);
  const started = await givenMeetup('avery', MAPLE, '-1 hour');
  for (const id of [open, cancelled, started]) await ownerRsvp('sam', id);
  await cancelAs('avery', cancelled);
  assert.deepEqual(await attendees(cancelled), [USER.sam], 'attendees stay listed after a cancel');
  for (const id of [open, cancelled, started]) {
    assert.equal(await withdrawAs('sam', id), 1);
    assert.deepEqual(await attendees(id), []);
  }
});

test('withdraw: nobody can remove someone else, not even the creator', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('jordan', id);
  for (const name of ['sam', 'avery'] as const) {
    const removed = await serverAs(name, (db) => db.query(
      'delete from public.rsvps where meetup_id = $1 and user_id = $2', [id, USER.jordan]));
    assert.equal(removed.rowCount, 0, name);
  }
});

test('direct writes: the app cannot RSVP or withdraw without the server', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('sam', id);
  const sam = await as('sam');
  const jordan = await as('jordan');
  assert.equal((await jordan.from('rsvps').insert({ meetup_id: id })).error?.code, DENIED);
  assert.equal((await sam.from('rsvps').delete().eq('meetup_id', id)).error?.code, DENIED);
  assert.equal((await anonymous.from('rsvps').select('*')).error?.code, DENIED);
});

test('attendee list: members see names, outsiders see nothing', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('jordan', id);
  for (const name of ['avery', 'jordan', 'sam'] as const) {
    const detail = await detailFor(name, id);
    assert.deepEqual(detail!.rsvps, [{ user: { id: USER.jordan, display_name: 'Jordan Price' } }], name);
  }
  assert.equal(await detailFor('taylor', id), null);
  assert.deepEqual((await (await as('taylor')).from('rsvps').select('*')).data, []);
});

test('exact point: hidden, then shown on RSVP, then hidden again on withdraw', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const exact = { place_name: POINT.place, lat: POINT.lat, lng: POINT.lng };

  const before = await detailFor('sam', id);
  assert.equal(before!.point, null);
  assert.equal(before!.area!.radius_m, 750);

  await rsvpAs('sam', id);
  assert.deepEqual((await detailFor('sam', id))!.point, exact);

  await withdrawAs('sam', id);
  assert.deepEqual(await detailFor('sam', id), before);
});

test('leaving the group ends an attendee\'s access and removes them from the list', async () => {
  const id = await givenMeetup('morgan', RIVERSIDE);
  await rsvpAs('casey', id);
  const membership = [RIVERSIDE, USER.casey];
  await owner.query('delete from public.group_memberships where group_id = $1 and user_id = $2', membership);
  try {
    assert.equal(await detailFor('casey', id), null);
    assert.deepEqual((await (await as('casey')).from('meetup_points').select('*').eq('meetup_id', id)).data, []);
    assert.deepEqual((await detailFor('morgan', id))!.rsvps, []);
  } finally {
    await owner.query('insert into public.group_memberships (group_id, user_id) values ($1, $2)', membership);
  }
});

// --- RSVP and cancel at the same moment, on two real connections ----------

const CANCEL = `update public.meetups set status = 'cancelled' where id = $1`;
const RSVP = 'insert into public.rsvps (meetup_id) values ($1)';

/** Holds `first` open, proves `second` is waiting on it, then commits `first`. */
async function race(first: [Name, string], second: [Name, string], id: string) {
  const a = await server.connect();
  const b = await server.connect();
  try {
    await a.query('begin');
    await actAs(a, first[0]);
    await b.query('begin');
    await actAs(b, second[0]);
    const pid = (await b.query('select pg_backend_pid() as pid')).rows[0].pid;

    await a.query(first[1], [id]);
    const waiting = b.query(second[1], [id]).then(
      (r) => ({ rowCount: r.rowCount, code: undefined }),
      (e) => ({ rowCount: 0, code: e.code as string }),
    );
    let blocked = false;
    for (let i = 0; i < 100 && !blocked; i++) {
      const { rows } = await owner.query('select cardinality(pg_blocking_pids($1)) as n', [pid]);
      blocked = rows[0].n > 0;
      if (!blocked) await new Promise((r) => setTimeout(r, 20));
    }
    await a.query('commit');
    const result = await waiting;
    await b.query(result.code ? 'rollback' : 'commit');
    return { blocked, ...result };
  } finally {
    a.release();
    b.release();
  }
}

test('race: cancel gets there first, so the RSVP waits and is refused', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const result = await race(['avery', CANCEL], ['sam', RSVP], id);
  assert.deepEqual(result, { blocked: true, rowCount: 0, code: CANCELLED });
  assert.deepEqual(await attendees(id), []);
});

test('race: RSVP gets there first, so it stays on the cancelled meetup', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const result = await race(['sam', RSVP], ['avery', CANCEL], id);
  assert.deepEqual(result, { blocked: true, rowCount: 1, code: undefined });
  assert.deepEqual(await attendees(id), [USER.sam]);
  assert.equal((await detailFor('sam', id))!.status, 'cancelled');
});
