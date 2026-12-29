// What the Meetups and Profile screens read, through the app's own code.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { MeetupSummary } from '@altair/contract';
import { createApi } from '../app/src/api.ts';
import { groupLists } from '../app/src/meetup-lists.ts';
import { SessionManager } from '../app/src/session.ts';
import {
  cleanUp, givenMeetup, MAPLE, type Name, RIVERSIDE, rsvpAs, USER, withdrawAs,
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

test('meetups list: "going" is about me, not about whoever else has RSVPd', async () => {
  const id = await givenMeetup('avery', MAPLE);
  await rsvpAs('jordan', id);
  const sam = await appAs('sam');
  const going = async () => (await sam.api.groupMeetups(MAPLE)).find((m) => m.id === id)!.going;
  assert.equal(await going(), false);
  await rsvpAs('sam', id);
  assert.equal(await going(), true);
  await withdrawAs('sam', id);
  assert.equal(await going(), false);
  await sam.signOut();
});

test('meetups list and profile: the raw replies hold no place, coordinate or home location', async () => {
  const id = await givenMeetup('avery', RIVERSIDE);
  await rsvpAs('riley', id); // even for a walk whose exact spot Riley may see
  const riley = await appAs('riley');
  await riley.api.me();
  await riley.api.myGroups();
  await riley.api.groupMeetups(RIVERSIDE);
  assert.equal(riley.replies.length, 3);
  const fields = new Set<string>();
  for (const text of riley.replies) {
    JSON.parse(text, (key, value) => { if (key && !/^\d+$/.test(key)) fields.add(key); return value; });
    assert.doesNotMatch(text, /Fountain|39\.999134|99\.999461/);
  }
  assert.deepEqual([...fields].sort(), [
    'created_by', 'display_name', 'group_id', 'id', 'mine', 'name', 'starts_at', 'status',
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
const walk = (title: string, hours: number): MeetupSummary => ({
  id: USER.avery, groupId: MAPLE, createdBy: USER.avery,
  status: 'scheduled', title, startsAt: new Date(NOW + hours * 3_600_000).toISOString(),
});
const titles = (list: { title: string }[]) => list.map((m) => m.title);

test('meetups list: coming up soonest first, then earlier ones latest first', () => {
  const { coming, earlier } = groupLists(
    [walk('last week', -168), walk('today', -1), walk('later', 9), walk('soon', 1)], NOW);
  assert.deepEqual(titles(coming), ['soon', 'later']);
  assert.deepEqual(titles(earlier), ['today', 'last week']);
});
