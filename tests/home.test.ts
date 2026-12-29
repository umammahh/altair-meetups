// What the Home, Meetups and Profile screens read, through the app's own code.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { UpcomingMeetup } from '@altair/contract';
import { createApi } from '../app/src/api.ts';
import { groupLists, homeLists } from '../app/src/meetup-lists.ts';
import { SessionManager } from '../app/src/session.ts';
import {
  cancelAs, cleanUp, givenMeetup, MAPLE, type Name, RIVERSIDE, rsvpAs, SEEDED, USER, withdrawAs,
} from './helpers.ts';

after(cleanUp);

/** Signs in as the app does, and keeps the raw text of everything Supabase's data API sends. */
async function appAs(name: Name) {
  const replies: string[] = [];
  const manager = new SessionManager({
    supabaseUrl: process.env.SUPABASE_URL!,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY!,
    apiUrl: 'http://unused.test',
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (String(input).includes('/rest/v1/')) replies.push(await response.clone().text());
      return response;
    },
  }, { read: async () => null, write: async () => {}, remove: async () => {} });
  assert.equal(await manager.signIn(`${name}@example.test`, 'altair-fixture-pass'), null);
  const state = manager.state();
  assert.equal(state.status, 'signedIn');
  const { session } = state as Extract<typeof state, { status: 'signedIn' }>;
  return { api: createApi(session), replies, signOut: manager.signOut };
}

test('home: meetups from all my groups, and from no others', async () => {
  const seenBy = async (name: Name) => {
    const app = await appAs(name);
    const meetups = await app.api.upcoming();
    await app.signOut();
    return Object.values(SEEDED).filter((id) => meetups.some((m) => m.id === id));
  };
  assert.deepEqual(await seenBy('riley'), [SEEDED.saturday, SEEDED.weeknight, SEEDED.riverside]);
  assert.deepEqual(await seenBy('sam'), [SEEDED.saturday, SEEDED.weeknight]);
  assert.deepEqual(await seenBy('quinn'), [SEEDED.riverside]);

  const taylor = await appAs('taylor');
  assert.deepEqual(await taylor.api.upcoming(), []);
  await taylor.signOut();
});

test('home: "going" is about me, not about whoever else has RSVPd', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('jordan', id);
  const sam = await appAs('sam');
  const going = async () => (await sam.api.upcoming()).find((m) => m.id === id)!.going;
  assert.equal(await going(), false);
  await rsvpAs('sam', id);
  assert.equal(await going(), true);
  await withdrawAs('sam', id);
  assert.equal(await going(), false);
  await sam.signOut();
});

test('home: started meetups are left out, cancelled ones are marked', async () => {
  const started = await givenMeetup('avery', MAPLE, '-1 hour');
  const cancelled = await givenMeetup('avery', MAPLE);
  await cancelAs('avery', cancelled);
  const sam = await appAs('sam');
  const meetups = await sam.api.upcoming();
  assert.equal(meetups.some((m) => m.id === started), false);
  assert.equal(meetups.find((m) => m.id === cancelled)?.status, 'cancelled');
  await sam.signOut();
});

test('home, lists and profile: the raw replies hold no place, coordinate or home location', async () => {
  const id = await givenMeetup('avery', RIVERSIDE);
  await rsvpAs('riley', id); // even for a walk whose exact spot Riley may see
  const riley = await appAs('riley');
  await riley.api.upcoming();
  await riley.api.me();
  await riley.api.myGroups();
  await riley.api.groupMeetups(RIVERSIDE);
  assert.equal(riley.replies.length, 4);
  const fields = new Set<string>();
  for (const text of riley.replies) {
    JSON.parse(text, (key, value) => { if (key && !/^\d+$/.test(key)) fields.add(key); return value; });
    assert.doesNotMatch(text, /Fountain|39\.999134|99\.999461/);
  }
  assert.deepEqual([...fields].sort(), [
    'created_by', 'display_name', 'group', 'group_id', 'id', 'mine', 'name', 'starts_at', 'status',
    'title', 'user_id',
  ]);
  await riley.signOut();
});

test('profile: my own name and email, and nothing else', async () => {
  const sam = await appAs('sam');
  assert.deepEqual(await sam.api.me(), { name: 'Sam Okafor', email: 'sam@example.test' });
  await sam.signOut();
});

const NOW = Date.parse('2027-01-01T12:00:00Z');
const walk = (title: string, hours: number, extra: Partial<UpcomingMeetup> = {}): UpcomingMeetup => ({
  id: USER.avery, groupId: MAPLE, createdBy: USER.avery, groupName: 'Maple Street Walkers', going: false,
  status: 'scheduled', title, startsAt: new Date(NOW + hours * 3_600_000).toISOString(), ...extra,
});
const titles = (list: { title: string }[]) => list.map((m) => m.title);

test('home: my next meetup is the soonest one I am going to or created', () => {
  const others = walk('someone else\'s', 1);
  const mine = walk('created by me', 3, { createdBy: USER.sam });
  const going = walk('going', 2, { going: true });
  const all = homeLists([mine, going, others], USER.sam, NOW);
  assert.equal(all.next?.title, 'going');
  assert.deepEqual(titles(all.later), ['someone else\'s', 'created by me']);
  assert.equal(homeLists([mine, others], USER.sam, NOW).next?.title, 'created by me');
  assert.equal(homeLists([others], USER.sam, NOW).next, null);
});

test('home: a cancelled walk is never next, and only shows if I was going', () => {
  const { next, later } = homeLists([
    walk('cancelled, going', 1, { status: 'cancelled', going: true }),
    walk('cancelled, not going', 2, { status: 'cancelled' }),
    walk('on', 3, { going: true }),
    walk('just started', -1, { going: true }),
  ], USER.sam, NOW);
  assert.equal(next?.title, 'on');
  assert.deepEqual(titles(later), ['cancelled, going']);
});

test('meetups list: coming up soonest first, then earlier ones latest first', () => {
  const { coming, earlier } = groupLists(
    [walk('last week', -168), walk('today', -1), walk('later', 9), walk('soon', 1)], NOW);
  assert.deepEqual(titles(coming), ['soon', 'later']);
  assert.deepEqual(titles(earlier), ['today', 'last week']);
});
