// Which buttons and people the detail screen shows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeetupDetail } from '@altair/contract';
import { viewOf } from '../app/src/meetup-view.ts';
import { closePools, MAPLE, USER } from './helpers.ts';

test.after(closePools);

const now = Date.parse('2027-01-04T12:00:00Z');
const person = (id: string, displayName: string) => ({ id, displayName });
const avery = person(USER.avery, 'Avery'), riley = person(USER.riley, 'Riley'), sam = person(USER.sam, 'Sam');
const meetup = (changes: Partial<MeetupDetail> = {}): MeetupDetail => ({
  id: MAPLE, groupId: MAPLE, createdBy: avery.id, title: 'Test walk', startsAt: '2027-01-04T18:00:00.000Z',
  status: 'scheduled', host: avery, attendees: [],
  location: { kind: 'approximate', centerLat: 40, centerLng: -100, radiusM: 750 }, ...changes,
});
const started = { startsAt: '2027-01-04T11:59:00.000Z' };

test('detail: only the creator gets edit and cancel; after the start only cancel is left', () => {
  const buttons = (userId: string, changes = {}) => {
    const { canEdit, canCancel } = viewOf(meetup(changes), userId, now);
    return { canEdit, canCancel };
  };
  assert.deepEqual(buttons(avery.id), { canEdit: true, canCancel: true });
  assert.deepEqual(buttons(avery.id, started), { canEdit: false, canCancel: true });
  assert.deepEqual(buttons(avery.id, { status: 'cancelled' }), { canEdit: false, canCancel: false });
  for (const changes of [{}, started, { attendees: [sam] }]) {
    assert.deepEqual(buttons(sam.id, changes), { canEdit: false, canCancel: false });
  }
});

const listed = (m: MeetupDetail, userId = sam.id) => {
  const { people, rsvps } = viewOf(m, userId, now);
  return { people: people.map((p) => (p.isHost ? `${p.displayName} (host)` : p.displayName)), rsvps };
};

test('going: the host is first and not counted', () => {
  assert.deepEqual(listed(meetup()), { people: ['Avery (host)'], rsvps: 0 });
  const sams = meetup({ createdBy: sam.id, host: sam, attendees: [avery, riley] });
  for (const viewer of [sam.id, avery.id]) {
    assert.deepEqual(listed(sams, viewer), { people: ['Sam (host)', 'Avery', 'Riley'], rsvps: 2 });
  }
});

test('going: a host who RSVP\'d is listed once, and counted', () => {
  assert.deepEqual(listed(meetup({ attendees: [avery, riley] })), { people: ['Avery (host)', 'Riley'], rsvps: 2 });
});

test('going: no host once the creator has left the group', () => {
  assert.deepEqual(listed(meetup({ host: null })), { people: [], rsvps: 0 });
  assert.deepEqual(listed(meetup({ host: null, attendees: [riley] })), { people: ['Riley'], rsvps: 1 });
});

test('RSVP button: never for the creator, who can still withdraw an RSVP they made', () => {
  const rsvp = (userId: string, changes = {}) => {
    const { canRsvp, going } = viewOf(meetup(changes), userId, now);
    return { canRsvp, going };
  };
  assert.deepEqual(rsvp(avery.id), { canRsvp: false, going: false });
  assert.deepEqual(rsvp(avery.id, { attendees: [avery] }), { canRsvp: false, going: true });
  assert.deepEqual(rsvp(sam.id), { canRsvp: true, going: false });
  assert.deepEqual(rsvp(sam.id, { host: null }), { canRsvp: true, going: false });
  assert.deepEqual(rsvp(sam.id, { attendees: [sam] }), { canRsvp: false, going: true });
  assert.deepEqual(rsvp(sam.id, started), { canRsvp: false, going: false });
});
