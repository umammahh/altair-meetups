import { serve } from '@hono/node-server';
import pg from 'pg';
import { createApp } from './app.ts';
import { createVerifier } from './auth.ts';
import { createDb } from './db.ts';

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run: npm run setup`);
  return value;
};

const pool = new pg.Pool({
  connectionString: env('DATABASE_URL'),
  max: 10,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 5_000,
});
// Idle connections drop when the database restarts; the pool replaces them.
pool.on('error', (e) => console.error(`Idle database connection lost: ${e.name}`));

const app = createApp({
  db: createDb(pool),
  verifyToken: createVerifier(env('SUPABASE_URL'), env('SUPABASE_PUBLISHABLE_KEY')),
});

// 0.0.0.0 so a phone on the same Wi-Fi can reach it.
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`Write server listening on port ${port}`);
});
