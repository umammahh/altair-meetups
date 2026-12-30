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
