import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  anonymous, as, closePools, DENIED, MAPLE, NAMES, owner, RIVERSIDE, serverAs, USER,
} from './helpers.ts';

after(closePools);

test('my groups: each user reads only their own groups', async () => {
  const groupsOf = async (name: (typeof NAMES)[number]) => {
    const { data, error } = await (await as(name)).from('groups').select('id, name').order('id');
    assert.ifError(error);
    return data!.map((g) => g.id);
  };
  assert.deepEqual(await groupsOf('sam'), [MAPLE]);
  assert.deepEqual(await groupsOf('riley'), [MAPLE, RIVERSIDE]);
  assert.deepEqual(await groupsOf('taylor'), []);
});

test('display names: visible to people who share a group, never to an outsider', async () => {
  const seenBy = async (name: (typeof NAMES)[number]) => {
    const { data, error } = await (await as(name)).from('users').select('id, display_name').order('id');
    assert.ifError(error);
    return data!.map((u) => u.id);
  };
  assert.deepEqual(await seenBy('sam'), [USER.avery, USER.jordan, USER.sam, USER.riley]);
  assert.deepEqual(await seenBy('taylor'), [USER.taylor]);
});

test('home location: no user can read or filter by it, not even their own', async () => {
  for (const name of NAMES) {
    const users = (await as(name)).from('users');
    for (const columns of ['*', 'home_lat', 'home_lng', 'id, home_lat']) {
      const { data, error } = await users.select(columns);
      assert.equal(error?.code, DENIED, `${name} selecting ${columns}`);
      assert.equal(data, null);
    }
    const filtered = await users.select('id').gt('home_lat', 0);
    assert.equal(filtered.error?.code, DENIED, `${name} filtering by home_lat`);
  }
});

test('home location: the write server cannot read it either', async () => {
  await assert.rejects(
    serverAs('sam', (db) => db.query('select home_lat from public.users')),
    { code: DENIED },
  );
});

test('home location: only the database owner holds a way to read it', async () => {
  const { rows } = await owner.query(`
    select r.rolname, a.attname
    from pg_attribute a cross join pg_roles r
    where a.attrelid = 'public.users'::regclass and a.attname like 'home_%'
      and r.rolname in ('anon', 'authenticated', 'meetup_server')
      and has_column_privilege(r.rolname, a.attrelid, a.attnum, 'select')`);
  assert.deepEqual(rows, []);
});

test('anonymous requests are refused on every starter table', async () => {
  for (const table of ['users', 'groups', 'group_memberships']) {
    const { data, error } = await anonymous.from(table).select('*');
    assert.equal(error?.code, DENIED, table);
    assert.equal(data, null);
  }
});

test('signed-in users cannot write to the starter tables', async () => {
  const taylor = await as('taylor');
  const joined = await taylor.from('group_memberships').insert({ group_id: MAPLE, user_id: USER.taylor });
  assert.equal(joined.error?.code, DENIED);
  const renamed = await taylor.from('users').update({ display_name: 'X' }).eq('id', USER.taylor);
  assert.equal(renamed.error?.code, DENIED);
});

test('the write server role is limited: no superuser, no RLS bypass, no extra memberships', async () => {
  const { rows } = await owner.query(`
    select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolinherit,
      (select count(*)::int from pg_auth_members where member = r.oid) as member_of
    from pg_roles r where rolname = 'meetup_server'`);
  assert.deepEqual(rows[0], {
    rolsuper: false, rolbypassrls: false, rolcreaterole: false,
    rolcreatedb: false, rolinherit: false, member_of: 0,
  });
});
