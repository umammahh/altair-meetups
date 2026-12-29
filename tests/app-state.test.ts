// The app's own session and meetup code, against the real database and server,
// with replies held back to arrive late.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';
import pg from 'pg';
import { createApi } from '../app/src/api.ts';
import { regionFor } from '../app/src/map-region.ts';
import { MeetupStore } from '../app/src/meetup-store.ts';
import { type Fetch, type Session, SessionManager } from '../app/src/session.ts';
import { createApp } from '../server/src/app.ts';
import { createVerifier } from '../server/src/auth.ts';
import { createDb } from '../server/src/db.ts';
import { cleanUp, givenMeetup, MAPLE, type Name, POINT, rsvpAs, USER } from './helpers.ts';

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc') as () => void;

const supabaseUrl = process.env.SUPABASE_URL!;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY!;
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const server = createApp({ db: createDb(pool), verifyToken: createVerifier(supabaseUrl, publishableKey) });
after(async () => {
  await pool.end();
  await cleanUp();
});

const API = 'http://api.test';
type Held = { url: string; arrived: Promise<void>; release: () => void };

/** A phone whose network can hold replies back, ignoring any cancellation. */
function phone() {
  let hold: ((method: string, url: string) => boolean) | null = null;
  let fail: ((method: string, url: string) => boolean) | null = null;
  const held: Held[] = [];
  const fetch: Fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = init?.method ?? 'GET';
    const { signal: _ignored, ...rest } = init ?? {};
    const reply = url.startsWith(API)
      ? Promise.resolve(server.request(url.slice(API.length), rest))
      : globalThis.fetch(input, rest);
    const losing = fail?.(method, url);
    if (hold?.(method, url)) {
      hold = null;
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      const response = await reply; // the server has answered; delivery waits
      const text = await response.text();
      held.push({ url, arrived: Promise.resolve(), release });
      await gate;
      return new Response(text, { status: response.status, headers: { 'Content-Type': 'application/json' } });
    }
    const response = await reply;
    if (losing) throw new TypeError('Network request failed');
    return response;
  };
  const manager = new SessionManager({ supabaseUrl, publishableKey, apiUrl: API, fetch });
  return {
    manager,
    holdNext: (match: typeof hold) => { hold = match; },
    failWhen: (match: typeof fail) => { fail = match; },
    async heldReply() {
      for (let i = 0; i < 200 && held.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
      assert.ok(held.length, 'no reply was held');
      return held.shift()!;
    },
    async signIn(name: Name): Promise<Session> {
      assert.equal(await manager.signIn(`${name}@example.test`, 'altair-fixture-pass'), null);
      const session = manager.current()!;
      assert.equal(session.userId, USER[name]);
      return session;
    },
  };
}
const isDetail = (_: string, url: string) => url.includes('/rest/v1/meetups');
const settle = () => new Promise((r) => setTimeout(r, 50));
const mentionsSpot = (value: unknown) => /Fountain|39\.999134|99\.999461/.test(JSON.stringify(value));
const open = async (session: Session, id: string) => {
  const store = new MeetupStore(session, createApi(session), id);
  await store.load();
  return store;
};
const ready = (store: MeetupStore) => {
  const state = store.state();
  assert.equal(state.status, 'ready', JSON.stringify(state));
  return state as Extract<typeof state, { status: 'ready' }>;
};

/** True once nothing in the program can reach the object any more. */
async function forgotten(ref: WeakRef<object>) {
  for (let i = 0; i < 20; i++) {
    gc();
    await new Promise((r) => setTimeout(r, 5));
    if (ref.deref() === undefined) return true;
  }
  return false;
}
const exactSpotIn = (store: MeetupStore) => {
  const { location } = ready(store).meetup;
  assert.equal(location.kind, 'exact');
  return new WeakRef(location);
};

test('RSVP moves the map from the circle to the pin with no further request', async () => {
  const p = phone();
  const store = await open(await p.signIn('sam'), await givenMeetup('avery', MAPLE));
  const circle = regionFor(ready(store).meetup.location);
  let reads = 0;
  p.failWhen((method, url) => { if (isDetail(method, url)) reads++; return false; });
  let updates = 0;
  store.subscribe(() => { updates++; });

  await store.rsvp();
  const pin = regionFor(ready(store).meetup.location);
  assert.deepEqual([pin.latitude, pin.longitude], [POINT.lat, POINT.lng]);
  assert.ok(pin.latitudeDelta < circle.latitudeDelta);
  assert.ok(updates > 0, 'the screen is told');
  assert.equal(reads, 0, 'no refresh was needed');
});

test('withdraw: nothing in the app still refers to the exact spot', async () => {
  const p = phone();
  const store = await open(await p.signIn('sam'), await givenMeetup('avery', MAPLE));
  await store.rsvp();
  const spot = exactSpotIn(store);
  await store.withdraw();
  assert.equal(ready(store).meetup.location.kind, 'approximate');
  assert.ok(!mentionsSpot(store.state()));
  assert.ok(await forgotten(spot));
});

test('withdraw: a slow read from before it cannot bring the spot back', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('sam', id);
  const store = await open(await p.signIn('sam'), id);
  p.holdNext(isDetail);
  const slow = store.load();
  const reply = await p.heldReply(); // answered while still attending
  await store.withdraw();
  reply.release();
  await slow;
  assert.equal(ready(store).meetup.location.kind, 'approximate');
  assert.ok(!mentionsSpot(store.state()));
});

test('withdraw: if the reply is lost, the spot is dropped, not kept on a guess', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('sam', id);
  const store = await open(await p.signIn('sam'), id);
  const spot = exactSpotIn(store);
  p.failWhen(() => true); // the server acts, but no answer gets through
  await store.withdraw();
  assert.equal(store.state().status, 'error');
  assert.ok(await forgotten(spot));
  p.failWhen(null);
  await store.load();
  assert.equal(ready(store).meetup.location.kind, 'approximate');
});

test('withdraw: with the reply lost, the spot is already gone while re-reading', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('sam', id);
  const store = await open(await p.signIn('sam'), id);
  p.failWhen((method) => method === 'DELETE');
  p.holdNext(isDetail);
  const withdrawing = store.withdraw();
  const reread = await p.heldReply();
  assert.deepEqual(store.state(), { status: 'loading' });
  reread.release();
  await withdrawing;
  assert.equal(ready(store).meetup.location.kind, 'approximate');
  assert.match(ready(store).notice!, /Can't reach the server/);
});

test('leaving the screen forgets the meetup, even if a read finishes later', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('sam', id);
  const store = await open(await p.signIn('sam'), id);
  const spot = exactSpotIn(store);
  p.holdNext(isDetail);
  const slow = store.load();
  const reply = await p.heldReply();
  store.close();
  reply.release();
  await slow;
  assert.deepEqual(store.state(), { status: 'loading' });
  assert.ok(await forgotten(spot));
});

test('switching user: the last user\'s late read never shows, and their data is let go', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('riley', id);
  const rileys = await p.signIn('riley');
  const store = await open(rileys, id);
  const spot = exactSpotIn(store);
  p.holdNext(isDetail);
  const direct = createApi(rileys).meetup(id).then(() => 'delivered', (e) => e.constructor.name);
  const reply = await p.heldReply();

  await p.manager.signOut();
  assert.equal(p.manager.current(), null);
  assert.deepEqual(store.state(), { status: 'loading' });
  const sams = await p.signIn('sam');
  const samsStore = await open(sams, id);
  reply.release();

  assert.equal(await direct, 'SessionEnded');
  assert.equal(p.manager.current(), sams);
  assert.equal(ready(samsStore).meetup.location.kind, 'approximate');
  assert.ok(!mentionsSpot([store.state(), samsStore.state()]));
  assert.ok(await forgotten(spot));
});

test('switching user: a write finishing late neither shows nor runs as the new user', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  const store = await open(await p.signIn('riley'), id);
  p.holdNext((method) => method === 'PUT');
  const slow = store.rsvp();
  const reply = await p.heldReply();
  await p.manager.signOut();
  const samsStore = await open(await p.signIn('sam'), id);
  reply.release();
  await slow;
  assert.deepEqual(store.state(), { status: 'loading' });
  const { attendees, location } = ready(samsStore).meetup;
  assert.deepEqual(attendees.map((a) => a.id), [USER.riley], 'Riley\'s RSVP counted for Riley only');
  assert.equal(location.kind, 'approximate');
});

test('switching user: a slow sign-in cannot replace a newer one', async () => {
  const p = phone();
  p.holdNext((_, url) => url.includes('/auth/v1/token'));
  const slow = p.manager.signIn('riley@example.test', 'altair-fixture-pass');
  const reply = await p.heldReply();
  const sams = await p.signIn('sam');
  reply.release();
  await slow;
  await settle();
  assert.equal(p.manager.current(), sams);
});

test('sign-out clears at once, without waiting for the network', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('sam', id);
  const store = await open(await p.signIn('sam'), id);
  const done = p.manager.signOut(); // deliberately not awaited yet
  assert.equal(p.manager.current(), null);
  assert.deepEqual(store.state(), { status: 'loading' });
  await done;
});

test('sign-in: a wrong password is explained and leaves nobody signed in', async () => {
  const p = phone();
  assert.match((await p.manager.signIn('sam@example.test', 'wrong'))!, /don't match/);
  assert.equal(p.manager.current(), null);
});

test('refusals are shown, with the meetup re-read', async () => {
  const p = phone();
  const id = await givenMeetup('avery', MAPLE);
  const store = await open(await p.signIn('sam'), id);
  await store.cancel();
  const state = ready(store);
  assert.match(state.notice!, /Only the person who created/);
  assert.equal(state.meetup.status, 'scheduled');
});
