// Editing a meetup: the rules the database itself enforces, whatever the
// write server's code does.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  actAs, as, cancelAs, cleanUp, DENIED, detailFor, editAs, givenMeetup, MAPLE, MOVED, movePointAs,
  type Name, owner, POINT, RIVERSIDE, rsvpAs, server, USER,
} from './helpers.ts';

after(cleanUp);
const CANCELLED = 'MT001', STARTED = 'MT002', PAST_START = 'MT003', REFUSED = '23514';

const rowOf = async (id: string) => (await owner.query(
  `select m.title, m.group_id, m.created_by, m.status, m.starts_at::text, p.place_name, p.lat, p.lng, a.center_lat, a.center_lng
   from public.meetups m join public.meetup_points p on p.meetup_id = m.id
   join public.meetup_areas a on a.meetup_id = m.id where m.id = $1`, [id])).rows[0];
const later = `starts_at = clock_timestamp() + interval '5 days'`;

test('edit: only the creator can, not an outsider, a member or an attendee', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const before = await rowOf(id);
  for (const name of ['taylor', 'quinn', 'sam', 'riley'] as const) {
    assert.equal(await editAs(name, id, `title = 'Hijacked'`), 0, name);
    assert.equal(await editAs(name, id, later), 0, name);
    assert.equal(await movePointAs(name, id), 0, name);
  }
  assert.deepEqual(await rowOf(id), before);

  assert.equal(await editAs('avery', id, `title = 'New title', ${later}`), 1);
  assert.equal(await movePointAs('avery', id), 1);
  const now = await rowOf(id);
  assert.equal(now.title, 'New title');
  assert.equal(now.place_name, MOVED.place);
  assert.notEqual(now.starts_at, before.starts_at);
});

test('edit: refused once cancelled', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', id);
  const before = await rowOf(id);
  assert.equal(await editAs('avery', id, `title = 'Too late'`), 0);
  await assert.rejects(movePointAs('avery', id), { code: CANCELLED });
  await assert.rejects(owner.query(`update public.meetups set title = 'x' where id = $1`, [id]), { code: CANCELLED });
  assert.deepEqual(await rowOf(id), before);
});

test('edit: refused once started, even by moving the start or cancelling in the same step', async () => {
  const id = await givenMeetup('avery', MAPLE, '-1 minute');
  const before = await rowOf(id);
  for (const set of [`title = 'Too late'`, later, `title = 'Too late', status = 'cancelled'`]) {
    await assert.rejects(editAs('avery', id, set), { code: STARTED }, set);
  }
  await assert.rejects(movePointAs('avery', id), { code: STARTED });
  assert.deepEqual(await rowOf(id), before);
  assert.equal(await cancelAs('avery', id), 1, 'cancelling after the start still works');
});

test('edit: a new start must be in the future', async () => {
  const id = await givenMeetup('avery', MAPLE);
  for (const start of ['clock_timestamp()', `clock_timestamp() - interval '1 day'`]) {
    await assert.rejects(editAs('avery', id, `starts_at = ${start}`), { code: PAST_START }, start);
  }
});

test('edit: nobody can change the group or the creator', async () => {
  const id = await givenMeetup('riley', MAPLE); // Riley is in both groups
  for (const [set, value] of [['group_id = $2', RIVERSIDE], ['created_by = $2', USER.sam]] as const) {
    await assert.rejects(editAs('riley', id, set, [value]), { code: DENIED }, set);
    await assert.rejects(owner.query(`update public.meetups set ${set} where id = $1`, [id, value]), { code: REFUSED }, set);
  }
});

test('edit: blank and over-long titles are refused', async () => {
  const id = await givenMeetup('avery', MAPLE);
  for (const title of ['', '  ', 'x'.repeat(81)]) {
    await assert.rejects(editAs('avery', id, 'title = $2', [title]), { code: REFUSED });
  }
});

test('edit: a creator who left the group cannot', async () => {
  const id = await givenMeetup('quinn', RIVERSIDE);
  const membership = [RIVERSIDE, USER.quinn];
  await owner.query('delete from public.group_memberships where group_id = $1 and user_id = $2', membership);
  try {
    assert.equal(await editAs('quinn', id, `title = 'Still mine?'`), 0);
    assert.equal(await movePointAs('quinn', id), 0);
  } finally {
    await owner.query('insert into public.group_memberships (group_id, user_id) values ($1, $2)', membership);
  }
});

test('moved meeting point: the circle moves too, and only attendees and the creator see the spot', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const before = (await detailFor('sam', id))!.area!;
  await movePointAs('avery', id);
  const sam = (await detailFor('sam', id))!;
  assert.equal(sam.point, null);
  assert.notDeepEqual(sam.area, before);
  const { rows: [expected] } = await owner.query('select * from app.approximate_area($1, $2)', [MOVED.lat, MOVED.lng]);
  assert.deepEqual(sam.area, expected);
  for (const name of ['avery', 'riley'] as const) {
    assert.deepEqual((await detailFor(name, id))!.point, { place_name: MOVED.place, lat: MOVED.lat, lng: MOVED.lng }, name);
  }
  assert.equal(await detailFor('taylor', id), null);
  assert.doesNotMatch(JSON.stringify(sam), /Bandstand|40\.021357|99\.976543|Fountain|39\.999134/);
});

test('direct writes: the app cannot edit without the server, even as the creator', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const before = await rowOf(id);
  for (const name of ['avery', 'riley', 'sam', 'taylor'] as const) {
    const client = await as(name);
    for (const attempt of [
      client.from('meetups').update({ title: 'Direct' }).eq('id', id),
      client.from('meetups').update({ starts_at: '2027-06-01T00:00:00Z' }).eq('id', id),
      client.from('meetups').update({ group_id: RIVERSIDE }).eq('id', id),
      client.from('meetups').update({ created_by: USER.sam }).eq('id', id),
      client.from('meetup_points').update({ place_name: 'Direct', lat: 0 }).eq('meetup_id', id),
      client.from('meetup_areas').update({ center_lat: 0 }).eq('meetup_id', id),
    ]) assert.equal((await attempt).error?.code, DENIED, name);
  }
  assert.deepEqual(await rowOf(id), before);
});

// --- Edit, cancel and RSVP at the same moment, on two real connections ----

const CANCEL = `update public.meetups set status = 'cancelled' where id = $1`;
const RETITLE = `update public.meetups set title = 'Edited' where id = $1`;
const MOVE = 'update public.meetup_points set lat = 40.021357 where meetup_id = $1';
const MAY_EDIT = 'select app.can_edit($1)'; // what the write server asks first
const RSVP = 'insert into public.rsvps (meetup_id) values ($1)';

/** Holds `first` open, proves `second` is waiting on it, then commits `first`. */
async function race(first: [Name, string], second: [Name, string], id: string) {
  const a = await server.connect();
  const b = await server.connect();
  try {
    for (const [client, name] of [[a, first[0]], [b, second[0]]] as const) {
      await client.query('begin');
      await actAs(client, name);
    }
    const pid = (await b.query('select pg_backend_pid() as pid')).rows[0].pid;
    await a.query(first[1], [id]);
    const waiting = b.query(second[1], [id]).then(
      (r) => ({ rowCount: r.rowCount, code: undefined }),
      (e) => ({ rowCount: 0, code: e.code as string }),
    );
    let blocked = false;
    for (let i = 0; i < 100 && !blocked; i++) {
      blocked = (await owner.query('select cardinality(pg_blocking_pids($1)) as n', [pid])).rows[0].n > 0;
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

test('race: cancel gets there first, so the edit waits and changes nothing', async () => {
  for (const [sql, code] of [[MAY_EDIT, CANCELLED], [MOVE, CANCELLED], [RETITLE, undefined]] as const) {
    const id = await givenMeetup('avery', MAPLE);
    const result = await race(['avery', CANCEL], ['avery', sql], id);
    assert.deepEqual(result, { blocked: true, rowCount: 0, code }, sql);
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.title, row.lat], ['cancelled', 'Test walk', POINT.lat]);
  }
});

test('race: edit gets there first, so the cancel waits and cancels the edited meetup', async () => {
  for (const sql of [RETITLE, MOVE]) {
    const id = await givenMeetup('avery', MAPLE);
    const result = await race(['avery', sql], ['avery', CANCEL], id);
    assert.deepEqual(result, { blocked: true, rowCount: 1, code: undefined }, sql);
    const row = await rowOf(id);
    assert.equal(row.status, 'cancelled');
    assert.ok(row.title === 'Edited' || row.lat === MOVED.lat, 'the edit was kept');
  }
});

test('race: an RSVP and an edit take turns, and both succeed', async () => {
  const id = await givenMeetup('avery', MAPLE);
  assert.deepEqual(await race(['avery', MOVE], ['sam', RSVP], id), { blocked: true, rowCount: 1, code: undefined });
  assert.equal((await detailFor('sam', id))!.point!.lat, MOVED.lat);
  const other = await givenMeetup('avery', MAPLE);
  assert.deepEqual(await race(['sam', RSVP], ['avery', MOVE], other), { blocked: true, rowCount: 1, code: undefined });
});
