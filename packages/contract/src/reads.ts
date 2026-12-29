import { z } from 'zod';
import {
  groupMeetupsResponse, me, meetupDetail, myGroupsResponse, upcomingMeetupsResponse,
} from './responses.ts';

// The app reads from Supabase directly, under row-level security. These are
// the columns it asks for, and the checks that turn database rows into the
// contract's shapes. The server builds the same detail row for its replies.

const summaryColumns = 'id, group_id, created_by, title, starts_at, status';

export const MY_GROUPS_SELECT = 'id, name';
export const ME_SELECT = 'id, display_name';
export const GROUP_MEETUPS_SELECT = summaryColumns;
// Ask with mine.user_id set to the signed-in user, so only their own RSVP comes back.
export const UPCOMING_MEETUPS_SELECT =
  `${summaryColumns}, group:groups(name), mine:rsvps(user_id)`;
export const MEETUP_DETAIL_SELECT =
  `${summaryColumns}, ` +
  'area:meetup_areas(center_lat, center_lng, radius_m), ' +
  'point:meetup_points(place_name, lat, lng), ' +
  'rsvps(user:users(id, display_name))';

const summaryRow = z.strictObject({
  id: z.string(),
  group_id: z.string(),
  created_by: z.string(),
  title: z.string(),
  starts_at: z.iso.datetime({ offset: true }),
  status: z.string(),
});
const toSummary = (row: z.infer<typeof summaryRow>) => ({
  id: row.id,
  groupId: row.group_id,
  createdBy: row.created_by,
  title: row.title,
  startsAt: new Date(row.starts_at).toISOString(),
  status: row.status,
});

const detailRow = summaryRow.extend({
  area: z.strictObject({ center_lat: z.number(), center_lng: z.number(), radius_m: z.number() }),
  // null when row-level security withholds the exact point.
  point: z.strictObject({ place_name: z.string(), lat: z.number(), lng: z.number() }).nullable(),
  rsvps: z.array(z.strictObject({
    user: z.strictObject({ id: z.string(), display_name: z.string() }),
  })),
});

export const parseMyGroups = (rows: unknown) => myGroupsResponse.parse(rows);

export const parseGroupMeetups = (rows: unknown) =>
  groupMeetupsResponse.parse(z.array(summaryRow).parse(rows).map(toSummary));

const upcomingRow = summaryRow.extend({
  group: z.strictObject({ name: z.string() }),
  mine: z.array(z.strictObject({ user_id: z.string() })).max(1),
});
export const parseUpcomingMeetups = (rows: unknown) =>
  upcomingMeetupsResponse.parse(z.array(upcomingRow).parse(rows).map(({ group, mine, ...summary }) => ({
    ...toSummary(summary), groupName: group.name, going: mine.length > 0,
  })));

export function parseMe(input: unknown) {
  const row = z.strictObject({ id: z.string(), display_name: z.string() }).parse(input);
  return me.parse({ id: row.id, displayName: row.display_name });
}

export function parseMeetupDetail(input: unknown) {
  const { area, point, rsvps, ...summary } = detailRow.parse(input);
  return meetupDetail.parse({
    ...toSummary(summary),
    attendees: rsvps
      .map(({ user }) => ({ id: user.id, displayName: user.display_name }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    location: point
      ? { kind: 'exact', placeName: point.place_name, lat: point.lat, lng: point.lng }
      : {
          kind: 'approximate',
          centerLat: area.center_lat,
          centerLng: area.center_lng,
          radiusM: area.radius_m,
        },
  });
}
