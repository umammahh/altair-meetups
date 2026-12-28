import { z } from 'zod';

// Count characters the way Postgres does, so an emoji is one, not two.
const text = (label: string, max: number) =>
  z.string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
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

// Strict: an unknown field, such as a creator, is an error rather than ignored.
export const createMeetupRequest = z.strictObject({
  groupId: z.uuid('Choose a group'),
  title: text('Title', 80),
  startsAt: z.iso
    .datetime({ offset: true, error: 'Start time must be a date and time with a time zone' })
    .refine((s) => Date.parse(s) > Date.now(), 'Start time must be in the future'),
  meetingPoint,
});
export type CreateMeetupRequest = z.infer<typeof createMeetupRequest>;

// Cancel, RSVP and withdraw carry everything in the URL and the session.
export const meetupAction = z.strictObject({ meetupId });

export const endpoints = {
  createMeetup: { method: 'POST', path: () => '/meetups' },
  cancelMeetup: { method: 'POST', path: (id: string) => `/meetups/${id}/cancel` },
  rsvp: { method: 'PUT', path: (id: string) => `/meetups/${id}/rsvp` },
  withdraw: { method: 'DELETE', path: (id: string) => `/meetups/${id}/rsvp` },
} as const;
