import { z } from 'zod';

// Characters that take up no ink: spaces, controls, joiners, fillers, variation
// selectors and tags. They are fine inside a name (emoji and many languages
// need them), but a name can't be made only of them. Written out because the
// phone's JavaScript engine may not know Unicode's own names for these groups.
const ONLY_INVISIBLE =
  /^[\s\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]*$/u;
export const hasVisibleText = (s: string) => !ONLY_INVISIBLE.test(s);

// Count characters the way Postgres does, so an emoji is one, not two.
const text = (label: string, max: number) =>
  z.string({ error: `${label} is required` })
    .trim()
    .min(1, { error: `${label} is required`, abort: true })
    .refine(hasVisibleText, `${label} needs at least one visible character`)
    .refine((s) => [...s].length <= max, `${label} must be ${max} characters or fewer`)
    .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), `${label} contains characters that can't be used`);

const coordinate = (label: string, limit: number) =>
  z.number({ error: `${label} must be a number` })
    .min(-limit, `${label} must be between -${limit} and ${limit}`)
    .max(limit, `${label} must be between -${limit} and ${limit}`);

export const meetupId = z.uuid('Not a valid meetup ID');

export const meetingPoint = z.strictObject({
  placeName: text('Place name', 120),
  lat: coordinate('Latitude', 90),
  lng: coordinate('Longitude', 180),
});

/** Meetups can start up to one year ahead. The app's date picker stops here too. */
export function latestStart(now = new Date()) {
  const latest = new Date(now);
  latest.setUTCFullYear(latest.getUTCFullYear() + 1);
  return latest;
}
export const START_TOO_FAR = 'Start time can\'t be more than a year ahead';

const title = text('Title', 80);
const startsAt = z.iso
  .datetime({ offset: true, error: 'Start time must be a date and time with a time zone' })
  .refine((s) => Date.parse(s) > Date.now(), 'Start time must be in the future')
  .refine((s) => Date.parse(s) <= latestStart().getTime(), START_TOO_FAR);

// Strict: an unknown field, such as a creator, is an error rather than ignored.
export const createMeetupRequest = z.strictObject({
  groupId: z.uuid('Choose a group'),
  title,
  startsAt,
  meetingPoint,
});
export type CreateMeetupRequest = z.infer<typeof createMeetupRequest>;

// Only what changed is sent, so a new title is never refused because of the
// time. The group and creator aren't listed, so sending them is an error.
export const editMeetupRequest = z.strictObject({
  title: title.optional(),
  startsAt: startsAt.optional(),
  meetingPoint: meetingPoint.optional(),
}).refine((edit) => Object.values(edit).some((v) => v !== undefined), 'Nothing to change');
export type EditMeetupRequest = z.infer<typeof editMeetupRequest>;

// Cancel, RSVP and withdraw carry everything in the URL and the session.
export const meetupAction = z.strictObject({ meetupId });

export const endpoints = {
  createMeetup: { method: 'POST', path: () => '/meetups' },
  editMeetup: { method: 'PATCH', path: (id: string) => `/meetups/${id}` },
  cancelMeetup: { method: 'POST', path: (id: string) => `/meetups/${id}/cancel` },
  rsvp: { method: 'PUT', path: (id: string) => `/meetups/${id}/rsvp` },
  withdraw: { method: 'DELETE', path: (id: string) => `/meetups/${id}/rsvp` },
} as const;
