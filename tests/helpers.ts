import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';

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

/** Tell the database which verified user this transaction acts for. */
export const actAs = (db: pg.PoolClient, name: Name) =>
  db.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: USER[name], role: 'authenticated' }),
  ]);

/** Run one transaction the way the write server does. */
export async function serverAs<T>(name: Name, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await server.connect();
  try {
    await db.query('begin');
    await actAs(db, name);
    const result = await work(db);
    await db.query('commit');
    return result;
  } catch (error) {
    await db.query('rollback');
    throw error;
  } finally {
    db.release();
  }
}

export const closePools = () => Promise.all([owner.end(), server.end()]);
export const DENIED = '42501';
