// The edit form sends only what changed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editMeetupRequest, type MeetupDetail } from '@altair/contract';
import { changesTo, filledIn } from '../app/src/meetup-changes.ts';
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

test('unsaved changes, editing: typing something and putting it back is not a change', () => {
  assert.ok(changesTo(soon, { ...draft, title: 'Test walks' }));
  assert.equal(changesTo(soon, { ...draft, title: 'Test walk' }), null);
  // The pickers drop the seconds, so picking the same time again changes nothing.
  assert.equal(changesTo(soon, { ...draft, startsAt: new Date('2027-01-04T18:01:00Z') }), null);
  assert.ok(changesTo(soon, { ...draft, startsAt: new Date('2027-01-04T18:02:00Z') }));
});

test('unsaved changes, editing: a cleared or mistyped field still counts', () => {
  assert.ok(changesTo(soon, { ...draft, title: '' }));
  assert.ok(changesTo(soon, { ...draft, meetingPoint: { ...point, lat: undefined } }));
  assert.ok(changesTo(soon, { ...draft, meetingPoint: { ...point, lng: NaN } }));
});

test('unsaved changes, creating: an untouched form has none, and any one field is enough', () => {
  const start = new Date(2027, 0, 5, 18);
  const empty = { title: '', startsAt: start, meetingPoint: { placeName: '', lat: undefined, lng: undefined } };
  assert.equal(filledIn(empty, start), false);
  assert.equal(filledIn({ ...empty, title: '  ' }, start), false, 'spaces alone are nothing');
  for (const changed of [
    { title: 'Walk' }, { startsAt: new Date(2027, 0, 5, 19) },
    { meetingPoint: { ...empty.meetingPoint, placeName: 'North gate' } },
    { meetingPoint: { ...empty.meetingPoint, lat: 0 } }, { meetingPoint: { ...empty.meetingPoint, lng: NaN } },
  ]) assert.equal(filledIn({ ...empty, ...changed }, start), true, JSON.stringify(changed));
});
