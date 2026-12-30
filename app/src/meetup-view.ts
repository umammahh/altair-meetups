import type { MeetupDetail } from '@altair/contract';

/**
 * What the detail screen shows this person. It only decides which buttons
 * appear; the server and database decide who may do what.
 */
export function viewOf(meetup: MeetupDetail, userId: string, now = Date.now()) {
  const cancelled = meetup.status === 'cancelled';
  const closed = cancelled || Date.parse(meetup.startsAt) <= now;
  const isCreator = meetup.createdBy === userId;
  const going = meetup.attendees.some((a) => a.id === userId);
  return {
    closed,
    isCreator,
    going,
    canEdit: isCreator && !closed,
    canCancel: isCreator && !cancelled, // also after the start
  };
}
