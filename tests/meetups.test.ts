import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  anonymous, as, cancelAs, cleanUp, DENIED, givenMeetup, MAPLE, type Name, owner, POINT,
  RIVERSIDE, serverAs, track, USER,
} from './helpers.ts';

after(cleanUp);

const createAs = (name: Name, group: string, startsIn = '1 day', title = 'New walk') =>
  serverAs(name, async (db) => {
    const { rows } = await db.query(
      `insert into public.meetups (group_id, title, starts_at)
       values ($1, $2, clock_timestamp() + $3::interval) returning id, created_by, status`,
      [group, title, startsIn],
    );
    track(rows[0].id);
    await db.query(
      'insert into public.meetup_points (meetup_id, place_name, lat, lng) values ($1, $2, $3, $4)',
      [rows[0].id, POINT.place, POINT.lat, POINT.lng],
    );
    return rows[0];
  });

const statusOf = async (id: string) =>
  (await owner.query('select status from public.meetups where id = $1', [id])).rows[0].status;

test('create: a member can, and is recorded as the creator', async () => {
  const made = await createAs('sam', MAPLE);
  assert.equal(made.created_by, USER.sam);
  assert.equal(made.status, 'scheduled');
});

test('create: refused for a group the user is not in', async () => {
  await assert.rejects(createAs('sam', RIVERSIDE), { code: DENIED });
  await assert.rejects(createAs('taylor', MAPLE), { code: DENIED });
});

test('create: refused when the start is now or in the past', async () => {
  await assert.rejects(createAs('sam', MAPLE, '0 seconds'), { code: DENIED });
  await assert.rejects(createAs('sam', MAPLE, '-1 minute'), { code: DENIED });
});

test('create: the server cannot name someone else as creator', async () => {
  await assert.rejects(
    serverAs('sam', (db) => db.query(
      `insert into public.meetups (group_id, created_by, title, starts_at)
       values ($1, $2, 'Forged', now() + interval '1 day')`, [MAPLE, USER.avery])),
    { code: DENIED },
  );
});

test('create: blank, untrimmed and over-long titles are refused', async () => {
  for (const title of ['', '   ', ' padded', 'x'.repeat(81)]) {
    await assert.rejects(createAs('sam', MAPLE, '1 day', title), { code: '23514' }, JSON.stringify(title));
  }
  await createAs('sam', MAPLE, '1 day', 'x'.repeat(80));
});

test('read: members see the meetup, an outsider and another group see nothing', async () => {
  const id = await givenMeetup('avery', MAPLE);
  for (const [name, expected] of [['avery', 1], ['sam', 1], ['riley', 1], ['quinn', 0], ['taylor', 0]] as const) {
    const client = await as(name);
    for (const [table, column] of [['meetups', 'id'], ['meetup_areas', 'meetup_id']] as const) {
      const { data, error } = await client.from(table).select('*').eq(column, id);
      assert.ifError(error);
      assert.equal(data!.length, expected, `${name} reading ${table}`);
    }
  }
  for (const table of ['meetups', 'meetup_areas', 'meetup_points']) {
    assert.equal((await anonymous.from(table).select('*')).error?.code, DENIED, table);
  }
});

test('exact point: the creator sees it, a member who has not RSVPd does not', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const pointsFor = async (name: Name) => {
    const { data, error } = await (await as(name)).from('meetup_points').select('*').eq('meetup_id', id);
    assert.ifError(error);
    return data!;
  };
  assert.equal((await pointsFor('avery'))[0].place_name, POINT.place);
  assert.deepEqual(await pointsFor('sam'), []);
  assert.deepEqual(await pointsFor('taylor'), []);
});

test('cancel: only the creator can', async () => {
  const id = await givenMeetup('avery', MAPLE);
  for (const name of ['sam', 'riley', 'taylor'] as const) {
    assert.equal(await cancelAs(name, id), 0, name);
  }
  assert.equal(await statusOf(id), 'scheduled');
  assert.equal(await cancelAs('avery', id), 1);
  assert.equal(await statusOf(id), 'cancelled');
});

test('cancel: stays visible to the group, marked cancelled, and hidden from outsiders', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', id);
  const read = async (name: Name) =>
    (await (await as(name)).from('meetups').select('status').eq('id', id)).data;
  assert.deepEqual(await read('sam'), [{ status: 'cancelled' }]);
  assert.deepEqual(await read('taylor'), []);
});

test('cancel is final: not reopened by the creator, nor by the database owner', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', id);
  const reopen = `update public.meetups set status = 'scheduled' where id = $1`;
  const asCreator = await serverAs('avery', (db) => db.query(reopen, [id]));
  assert.equal(asCreator.rowCount, 0);
  await assert.rejects(owner.query(reopen, [id]), { code: '23514' });
});

test('direct writes: the app cannot skip the server, even as the creator', async () => {
  const id = await givenMeetup('avery', MAPLE);
  const avery = await as('avery');
  const attempts = {
    create: avery.from('meetups').insert({ group_id: MAPLE, title: 'Direct', starts_at: '2099-01-01T00:00:00Z' }),
    cancel: avery.from('meetups').update({ status: 'cancelled' }).eq('id', id),
    remove: avery.from('meetups').delete().eq('id', id),
    movePoint: avery.from('meetup_points').update({ lat: 0 }).eq('meetup_id', id),
    moveArea: avery.from('meetup_areas').update({ radius_m: 5000 }).eq('meetup_id', id),
  };
  for (const [what, attempt] of Object.entries(attempts)) {
    assert.equal((await attempt).error?.code, DENIED, what);
  }
  assert.equal(await statusOf(id), 'scheduled');
});

test('creator who left the group: loses sight of the meetup and cannot cancel it', async () => {
  const id = await givenMeetup('quinn', RIVERSIDE);
  const membership = [RIVERSIDE, USER.quinn];
  await owner.query('delete from public.group_memberships where group_id = $1 and user_id = $2', membership);
  try {
    const quinn = await as('quinn');
    assert.deepEqual((await quinn.from('meetups').select('id').eq('id', id)).data, []);
    assert.deepEqual((await quinn.from('meetup_points').select('*').eq('meetup_id', id)).data, []);
    assert.equal(await cancelAs('quinn', id), 0);
    assert.equal(await cancelAs('morgan', id), 0);
  } finally {
    await owner.query('insert into public.group_memberships (group_id, user_id) values ($1, $2)', membership);
  }
  assert.equal(await cancelAs('quinn', id), 1, 'rejoining restores access');
});
