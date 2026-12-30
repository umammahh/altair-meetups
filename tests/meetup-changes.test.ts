// The edit form sends only what changed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editMeetupRequest, type MeetupDetail } from '@altair/contract';
import { changesTo } from '../app/src/meetup-changes.ts';
import { MAPLE, MOVED, POINT, USER, closePools } from './helpers.ts';

test.after(closePools);

const point = { placeName: POINT.place, lat: POINT.lat, lng: POINT.lng };
const meetup = (startsAt: string): MeetupDetail => ({
  id: MAPLE, groupId: MAPLE, createdBy: USER.avery, title: 'Test walk', startsAt, status: 'scheduled',
  host: { id: USER.avery, displayName: 'Avery Collins' }, attendees: [], location: { kind: 'exact', ...point },
});
const soon = meetup('2027-01-04T18:01:09.677Z');
const draft = { title: soon.title, startsAt: new Date(soon.startsAt), meetingPoint: point };

test('edit form: saving without changes sends nothing', () => {
  assert.equal(changesTo(soon, draft), null);
  assert.equal(changesTo(soon, { ...draft, title: ' Test walk ' }), null);
});

test('edit form: only the changed part is sent', () => {
  assert.deepEqual(changesTo(soon, { ...draft, title: 'New' }), { title: 'New' });
  assert.deepEqual(changesTo(soon, { ...draft, startsAt: new Date('2027-01-05T09:00:00Z') }),
    { startsAt: '2027-01-05T09:00:00.000Z' });
  const moved = { ...point, lat: MOVED.lat };
  assert.deepEqual(changesTo(soon, { ...draft, meetingPoint: moved }), { meetingPoint: moved });
  assert.deepEqual(changesTo(soon, { ...draft, meetingPoint: { ...point, placeName: 'East gate' } }),
    { meetingPoint: { ...point, placeName: 'East gate' } });
});

test('edit form: a title-only change passes the checks whatever the start time is', () => {
  const old = meetup('2020-01-01T09:00:00.000Z');
  const changes = changesTo(old, { ...draft, title: 'New', startsAt: new Date(old.startsAt) });
  assert.ok(editMeetupRequest.safeParse(changes).success);
});
