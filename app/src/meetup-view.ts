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
  const { host, attendees } = meetup;
  return {
    closed,
    isCreator,
    going,
    canEdit: isCreator && !closed,
    canCancel: isCreator && !cancelled, // also after the start
    canRsvp: !isCreator && !going && !closed, // the host is there anyway
    /** The host first, then everyone else who RSVP'd. Nobody is listed twice. */
    people: [
      ...(host ? [{ ...host, isHost: true }] : []),
      ...attendees.filter((a) => a.id !== host?.id).map((a) => ({ ...a, isHost: false })),
    ],
    /** Only real RSVPs, so the host counts only if they made one. */
    rsvps: attendees.length,
  };
}
