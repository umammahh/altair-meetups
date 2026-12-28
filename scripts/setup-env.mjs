// Creates this machine's local settings. Safe to run again at any time.
// Gives the meetup_server database role a random password, and writes it to
// the git-ignored .env. Nothing secret is ever committed.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import pg from 'pg';

const root = fileURLToPath(new URL('..', import.meta.url));
const status = parseEnv(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
const { API_URL, DB_URL } = status;
const key = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
if (!API_URL || !DB_URL || !key) throw new Error('Supabase is not running. Run: npm run db:start');

const envPath = `${root}.env`;
const existing = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
const previous = existing.DATABASE_URL ? new URL(existing.DATABASE_URL).password : '';
const password = previous || randomBytes(24).toString('hex');

const owner = new pg.Client({ connectionString: DB_URL });
await owner.connect();
await owner.query(`alter role meetup_server login password ${pg.escapeLiteral(password)}`);
await owner.end();

const serverUrl = new URL(DB_URL);
serverUrl.username = 'meetup_server';
serverUrl.password = password;

writeFileSync(
  envPath,
  [
    '# Written by scripts/setup-env.mjs for this machine only. Do not commit.',
    `SUPABASE_URL=${API_URL}`,
    `SUPABASE_PUBLISHABLE_KEY=${key}`,
    `DATABASE_URL=${serverUrl}`,
    '',
  ].join('\n'),
  { mode: 0o600 },
);
// Kept apart so the server process is never given the owner's login.
writeFileSync(
  `${root}.env.test`,
  `# Database owner. Only the tests use it, to set up data.\nOWNER_DATABASE_URL=${DB_URL}\n`,
  { mode: 0o600 },
);
writeFileSync(
  `${root}app/.env`,
  `# Written by scripts/setup-env.mjs. The publishable key is safe in the app.\nEXPO_PUBLIC_SUPABASE_KEY=${key}\n`,
);
console.log('Wrote .env, .env.test and app/.env');
