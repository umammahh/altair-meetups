import { MEETUP_DETAIL_SELECT } from '@altair/contract';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { createDb } from '../server/src/db.ts';

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run: npm run setup`);
  return value;
};

const id = (prefix: string, n: number) => `${prefix}000000-0000-4000-8000-00000000000${n}`;
export const USER = {
  avery: id('a1', 1), jordan: id('a1', 2), sam: id('a1', 3), riley: id('a1', 4),
  morgan: id('a1', 5), casey: id('a1', 6), taylor: id('a1', 7), quinn: id('a1', 8),
} as const;
export type Name = keyof typeof USER;
export const NAMES = Object.keys(USER) as Name[];
export const MAPLE = id('b2', 1);
export const RIVERSIDE = id('b2', 2);

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const newClient = () =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_PUBLISHABLE_KEY'), options);

/** Nobody signed in. */
export const anonymous = newClient();

const sessions = new Map<Name, Promise<SupabaseClient>>();
/** The same client the app uses: publishable key plus the user's own session. */
export function as(name: Name): Promise<SupabaseClient> {
  let session = sessions.get(name);
  if (!session) {
    session = (async () => {
      const client = newClient();
      const { error } = await client.auth.signInWithPassword({
        email: `${name}@example.test`,
        password: 'altair-fixture-pass',
      });
      if (error) throw error;
      return client;
    })();
    sessions.set(name, session);
  }
  return session;
}

/** Database owner: test setup only. Bypasses row-level security. */
export const owner = new pg.Pool({ connectionString: env('OWNER_DATABASE_URL'), max: 4 });
/** The write server's own limited role. */
export const server = new pg.Pool({ connectionString: env('DATABASE_URL'), max: 4 });

/** For tests that must hold a transaction open: tell the database which verified user this transaction acts for. */
export const actAs = (db: pg.PoolClient, name: Name) =>
  db.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: USER[name], role: 'authenticated' }),
  ]);

/** Run one transaction through the write server's own database code. */
const db = createDb(server);
export const serverAs = <T>(name: Name, work: (tx: pg.PoolClient) => Promise<T>): Promise<T> =>
  db.withUser(USER[name], work);

export const closePools = () => Promise.all([owner.end(), server.end()]);
export const DENIED = '42501';

export const POINT = { place: 'Fountain plaza, Town Green', lat: 39.999134, lng: -99.999461 };

/** Create a meetup as the database owner, so tests can also make started ones. */
export async function givenMeetup(
  creator: Name, group: string, startsIn = '2 days', point = POINT,
): Promise<string> {
  const { rows } = await owner.query(
    `insert into public.meetups (group_id, created_by, title, starts_at)
     values ($1, $2, 'Test walk', now() + $3::interval) returning id`,
    [group, USER[creator], startsIn],
  );
  await owner.query('insert into public.meetup_points values ($1, $2, $3, $4)', [
    rows[0].id, point.place, point.lat, point.lng,
  ]);
  made.push(rows[0].id);
  return rows[0].id;
}
const made: string[] = [];
export const track = (meetupId: string) => (made.push(meetupId), meetupId);
/** Remove only what this test file created, then disconnect. */
export async function cleanUp() {
  await owner.query('delete from public.meetups where id = any($1)', [made]);
  await closePools();
}

export const cancelAs = (name: Name, meetupId: string) =>
  serverAs(name, async (db) =>
    (await db.query(`update public.meetups set status = 'cancelled' where id = $1`, [meetupId])).rowCount);

/** The write server's role, changing whatever it likes: the database decides. */
export const editAs = (name: Name, meetupId: string, set: string, values: unknown[] = []) =>
  serverAs(name, async (db) =>
    (await db.query(`update public.meetups set ${set} where id = $1`, [meetupId, ...values])).rowCount);
export const movePointAs = (name: Name, meetupId: string, point = MOVED) =>
  serverAs(name, async (db) => (await db.query(
    'update public.meetup_points set place_name = $2, lat = $3, lng = $4 where meetup_id = $1',
    [meetupId, point.place, point.lat, point.lng])).rowCount);
/** About 3 km from POINT, so in a different square of the map. */
export const MOVED = { place: 'Bandstand, Mill Pond', lat: 40.021357, lng: -99.976543 };

export const SEEDED = { saturday: id('c3', 1), weeknight: id('c3', 2), riverside: id('c3', 3) };

export const rsvpAs = (name: Name, meetupId: string) =>
  serverAs(name, async (db) => (await db.query(
    'insert into public.rsvps (meetup_id) values ($1) on conflict do nothing', [meetupId])).rowCount);
export const withdrawAs = (name: Name, meetupId: string) =>
  serverAs(name, async (db) => (await db.query(
    'delete from public.rsvps where meetup_id = $1 and user_id = $2', [meetupId, USER[name]])).rowCount);

/** Someone is out of a group while `work` runs, then back in. */
export async function whileOutOf(group: string, name: Name, work: () => Promise<void>) {
  const { rowCount } = await owner.query(
    'delete from public.group_memberships where group_id = $1 and user_id = $2', [group, USER[name]]);
  try {
    await work();
  } finally {
    if (rowCount) {
      await owner.query('insert into public.group_memberships (group_id, user_id) values ($1, $2)', [group, USER[name]]);
    }
  }
}

/** The app's own query: one request, and RLS decides what comes back. */
export const DETAIL = MEETUP_DETAIL_SELECT;
export type Detail = {
  id: string; title: string; status: string; host_name: string | null;
  area: { center_lat: number; center_lng: number; radius_m: number } | null;
  point: { place_name: string; lat: number; lng: number } | null;
  rsvps: { user: { id: string; display_name: string } }[];
};
export async function detailFor(name: Name, meetupId: string): Promise<Detail | null> {
  const { data, error } = await (await as(name))
    .from('meetups').select(DETAIL).eq('id', meetupId).maybeSingle();
  if (error) throw error;
  return data as unknown as Detail | null;
}
