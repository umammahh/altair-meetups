import type { MeetupDetail } from '@altair/contract';

export type Draft = {
  title: string;
  startsAt: Date;
  meetingPoint: { placeName: string; lat: number | undefined; lng: number | undefined };
};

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
    ...(startsAt.getTime() !== Date.parse(meetup.startsAt) && { startsAt: startsAt.toISOString() }),
    ...(!samePoint && { meetingPoint: point }),
  };
  return Object.keys(changes).length > 0 ? changes : null;
}
