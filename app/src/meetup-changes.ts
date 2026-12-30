import type { MeetupDetail } from '@altair/contract';

export type Draft = {
  title: string;
  startsAt: Date;
  meetingPoint: { placeName: string; lat: number | undefined; lng: number | undefined };
};

// The form picks whole minutes, so seconds it never showed aren't a change.
const sameMinute = (a: Date, b: Date) => Math.floor(a.getTime() / 60_000) === Math.floor(b.getTime() / 60_000);

/** Whether anything was entered in an empty create form, which opened with `start` picked. */
export const filledIn = ({ title, startsAt, meetingPoint: { placeName, lat, lng } }: Draft, start: Date) =>
  title.trim() !== '' || placeName.trim() !== '' || lat !== undefined || lng !== undefined || !sameMinute(startsAt, start);

/**
 * What to send when saving an edit: only what differs, so the server never
 * judges a time that wasn't touched. Null when nothing changed.
 */
export function changesTo(meetup: MeetupDetail, draft: Draft) {
  const { title, startsAt, meetingPoint: point } = draft;
  const { location } = meetup;
  const samePoint = location.kind === 'exact' && point.placeName.trim() === location.placeName
    && point.lat === location.lat && point.lng === location.lng;
  const changes = {
    ...(title.trim() !== meetup.title && { title }),
    ...(!sameMinute(startsAt, new Date(meetup.startsAt)) && { startsAt: startsAt.toISOString() }),
    ...(!samePoint && { meetingPoint: point }),
  };
  return Object.keys(changes).length > 0 ? changes : null;
}
