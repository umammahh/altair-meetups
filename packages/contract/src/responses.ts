import { z } from 'zod';

// Strict objects throughout: a field nobody agreed to send, such as a home
// location, fails the check instead of slipping through.

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const group = z.strictObject({ id: z.uuid(), name: z.string() });
export type Group = z.infer<typeof group>;
export const myGroupsResponse = z.array(group);

export const meetupSummary = z.strictObject({
  id: z.uuid(),
  groupId: z.uuid(),
  createdBy: z.uuid(),
  title: z.string(),
  startsAt: z.iso.datetime(),
  status: z.enum(['scheduled', 'cancelled']),
});
export type MeetupSummary = z.infer<typeof meetupSummary>;

/** A meetup in a group's list. Says nothing about where it is. */
export const listedMeetup = meetupSummary.extend({ going: z.boolean() });
export type ListedMeetup = z.infer<typeof listedMeetup>;
export const groupMeetupsResponse = z.array(listedMeetup);

/** The signed-in person's own name. Never a home location. */
export const me = z.strictObject({ id: z.uuid(), displayName: z.string() });
export type Me = z.infer<typeof me>;

/** What this member may see on the map: the spot itself, or only an area. */
export const meetupLocation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('exact'), placeName: z.string(), lat, lng }),
  z.strictObject({
    kind: z.literal('approximate'),
    centerLat: lat,
    centerLng: lng,
    radiusM: z.number().min(300),
  }),
]);
export type MeetupLocation = z.infer<typeof meetupLocation>;

export const attendee = z.strictObject({ id: z.uuid(), displayName: z.string() });

/** Returned by the detail read and by all five writes. */
export const meetupDetail = meetupSummary.extend({
  /** The creator, who may not have RSVP'd. Null once they have left the group. */
  host: attendee.nullable(),
  /** Only people who RSVP'd. Includes the host only if they did. */
  attendees: z.array(attendee),
  location: meetupLocation,
});
export type MeetupDetail = z.infer<typeof meetupDetail>;

export const errorCode = z.enum([
  'invalid_input',
  'unauthenticated',
  'not_found',
  'not_creator',
  'meetup_cancelled',
  'meetup_started',
  'server_error',
]);
export type ErrorCode = z.infer<typeof errorCode>;

export const errorResponse = z.strictObject({
  error: z.strictObject({
    code: errorCode,
    message: z.string(),
    fields: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponse>;
