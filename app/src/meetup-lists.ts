import type { MeetupSummary, UpcomingMeetup } from '@altair/contract';

const time = (m: MeetupSummary) => Date.parse(m.startsAt);
const soonestFirst = (a: MeetupSummary, b: MeetupSummary) => time(a) - time(b);

/**
 * Home: `next` is the soonest walk the person is going to or created. The rest
 * follow in date order. A cancelled walk is never `next`, but someone who was
 * going still sees it, so they don't turn up for it.
 */
export function homeLists(meetups: UpcomingMeetup[], userId: string, now = Date.now()) {
  const coming = meetups.filter((m) => time(m) > now).sort(soonestFirst);
  const next = coming.find((m) => m.status === 'scheduled' && (m.going || m.createdBy === userId)) ?? null;
  const later = coming.filter((m) => m !== next && (m.status === 'scheduled' || m.going));
  return { next, later };
}

/** A group's list: what's still to come, soonest first, then the latest to have started. */
export function groupLists(meetups: MeetupSummary[], now = Date.now()) {
  return {
    coming: meetups.filter((m) => time(m) > now).sort(soonestFirst),
    earlier: meetups.filter((m) => time(m) <= now).sort((a, b) => soonestFirst(b, a)),
  };
}
