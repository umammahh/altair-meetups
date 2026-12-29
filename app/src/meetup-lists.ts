import type { MeetupSummary } from '@altair/contract';

const time = (m: MeetupSummary) => Date.parse(m.startsAt);
const soonestFirst = (a: MeetupSummary, b: MeetupSummary) => time(a) - time(b);

/** A group's list: what's still to come, soonest first, then the latest to have started. */
export function groupLists<M extends MeetupSummary>(meetups: M[], now = Date.now()) {
  return {
    coming: meetups.filter((m) => time(m) > now).sort(soonestFirst),
    earlier: meetups.filter((m) => time(m) <= now).sort((a, b) => soonestFirst(b, a)),
  };
}
