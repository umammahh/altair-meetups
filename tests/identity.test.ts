// One user's identity must not carry over when a connection is reused.
// Every pool here has a single connection, so reuse is certain, not likely.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { createDb } from '../server/src/db.ts';
import { cleanUp, givenMeetup, MAPLE, rsvpAs, USER } from './helpers.ts';

const pools: pg.Pool[] = [];
const oneConnection = () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  pool.on('error', () => {});
  pools.push(pool);
  return { pool, db: createDb(pool) };
};
after(async () => {
  await Promise.all(pools.map((p) => p.end()));
  await cleanUp();
});

// Its own meetup, so using the app can't change the result.
let walk: string;
before(async () => {
  walk = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', walk);
});

const LOOK = `
  select pg_backend_pid() as pid,
    current_setting('request.jwt.claims', true) as claims,
    (select count(*)::int from public.meetups where id = $1) as meetups,
    (select count(*)::int from public.meetup_points where meetup_id = $1) as points`;
const look = async (q: pg.Pool | pg.PoolClient) => (await q.query(LOOK, [walk])).rows[0];

test('the next user on the same connection gets their own access, not the last user\'s', async () => {
  const { db } = oneConnection();
  const riley = await db.withUser(USER.riley, look);
  const sam = await db.withUser(USER.sam, look);
  const taylor = await db.withUser(USER.taylor, look);
  assert.equal(new Set([riley.pid, sam.pid, taylor.pid]).size, 1, 'same connection throughout');
  assert.deepEqual([riley.meetups, riley.points], [1, 1]);
  assert.deepEqual([sam.meetups, sam.points], [1, 0]);
  assert.deepEqual([taylor.meetups, taylor.points], [0, 0]);
});

test('a query that forgets to set an identity gets nobody\'s access', async () => {
  const { pool, db } = oneConnection();
  const riley = await db.withUser(USER.riley, look);
  const nobody = await look(pool);
  assert.equal(nobody.pid, riley.pid);
  assert.ok(!nobody.claims, 'identity was discarded');
  assert.deepEqual([nobody.meetups, nobody.points], [0, 0]);
});

test('the identity is also discarded when a request fails', async () => {
  const { pool, db } = oneConnection();
  let pid: number | undefined;
  await assert.rejects(db.withUser(USER.riley, async (tx) => {
    pid = (await look(tx)).pid;
    await tx.query('select 1 / 0');
  }), { code: '22012' });
  await assert.rejects(db.withUser(USER.riley, async () => { throw new Error('bug in our code'); }));
  const nobody = await look(pool);
  assert.equal(nobody.pid, pid);
  assert.ok(!nobody.claims);
  assert.deepEqual([nobody.meetups, nobody.points], [0, 0]);
});

test('a connection that breaks mid-request is thrown away, not reused', async () => {
  const { pool, db } = oneConnection();
  let pid: number | undefined;
  await assert.rejects(db.withUser(USER.riley, async (tx) => {
    pid = (await look(tx)).pid;
    await tx.query('select pg_terminate_backend(pg_backend_pid())');
  }));
  const nobody = await look(pool);
  assert.notEqual(nobody.pid, pid);
  assert.deepEqual([nobody.meetups, nobody.points], [0, 0]);
});
