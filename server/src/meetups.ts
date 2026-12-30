import {
  type CreateMeetupRequest, type EditMeetupRequest, type ErrorCode, type MeetupDetail, parseMeetupDetail,
} from '@altair/contract';
import type pg from 'pg';
import type { Db } from './db.ts';

/** A refusal the user should see, as opposed to a fault. */
export class Refused extends Error {
  readonly code: ErrorCode;
  readonly field: string | undefined;
  constructor(code: ErrorCode, message: string, field?: string) {
    super(message);
    this.code = code;
    this.field = field;
  }
}

// The same reply whether a meetup is hidden from this user or doesn't exist.
const notFound = () => new Refused('not_found', 'Meetup not found');

const pastStart = () => new Refused('invalid_input', 'Start time must be in the future', 'startsAt');

/** The database's own refusals, in words. Anything else is a fault and passes through. */
function refusalFor(error: unknown) {
  switch ((error as { code?: string }).code) {
    case 'MT001': return new Refused('meetup_cancelled', 'This meetup has been cancelled');
    case 'MT002': return new Refused('meetup_started', 'This meetup has already started');
    case 'MT003': return pastStart();
    default: return error;
  }
}

// Row-level security decides what this returns, exactly as for the app's reads.
async function readDetail(tx: pg.PoolClient, id: string): Promise<MeetupDetail> {
  const { rows } = await tx.query(
    `select m.id, m.group_id, m.created_by, m.title, m.status,
       to_jsonb(m.starts_at) as starts_at, public.host_name(m) as host_name,
       (select jsonb_build_object('center_lat', a.center_lat, 'center_lng', a.center_lng, 'radius_m', a.radius_m)
          from public.meetup_areas a where a.meetup_id = m.id) as area,
       (select jsonb_build_object('place_name', p.place_name, 'lat', p.lat, 'lng', p.lng)
          from public.meetup_points p where p.meetup_id = m.id) as point,
       (select coalesce(jsonb_agg(jsonb_build_object(
                 'user', jsonb_build_object('id', u.id, 'display_name', u.display_name))), '[]')
          from public.rsvps r join public.users u on u.id = r.user_id
          where r.meetup_id = m.id) as rsvps
     from public.meetups m where m.id = $1`,
    [id],
  );
  if (rows.length === 0) throw notFound();
  return parseMeetupDetail(rows[0]);
}

export function createMeetups(db: Db) {
  return {
    create: (userId: string, input: CreateMeetupRequest) =>
      db.withUser(userId, async (tx) => {
        const { rows: [check] } = await tx.query(
          `select exists (select 1 from public.groups where id = $1) as member,
                  $2::timestamptz > clock_timestamp() as future`,
          [input.groupId, input.startsAt],
        );
        if (!check.member) throw new Refused('not_found', 'Group not found');
        // Zod checked this too, but the database's clock is the one that counts.
        if (!check.future) throw pastStart();
        const { rows: [meetup] } = await tx.query(
          'insert into public.meetups (group_id, title, starts_at) values ($1, $2, $3) returning id',
          [input.groupId, input.title, input.startsAt],
        );
        const { placeName, lat, lng } = input.meetingPoint;
        await tx.query(
          'insert into public.meetup_points (meetup_id, place_name, lat, lng) values ($1, $2, $3, $4)',
          [meetup.id, placeName, lat, lng],
        );
        return readDetail(tx, meetup.id);
      }),

    // can_edit locks the meetup first, so a cancel at the same moment waits.
    edit: (userId: string, id: string, input: EditMeetupRequest) =>
      db.withUser(userId, async (tx) => {
        try {
          const { rows: [check] } = await tx.query('select app.can_edit($1) as allowed', [id]);
          if (!check.allowed) {
            await readDetail(tx, id); // not found, if this user can't see it
            throw new Refused('not_creator', 'Only the person who created this meetup can edit it');
          }
          if (input.title !== undefined || input.startsAt !== undefined) {
            await tx.query(
              `update public.meetups
               set title = coalesce($2, title), starts_at = coalesce($3, starts_at) where id = $1`,
              [id, input.title ?? null, input.startsAt ?? null],
            );
          }
          if (input.meetingPoint) {
            const { placeName, lat, lng } = input.meetingPoint;
            await tx.query(
              'update public.meetup_points set place_name = $2, lat = $3, lng = $4 where meetup_id = $1',
              [id, placeName, lat, lng],
            );
          }
        } catch (error) {
          throw refusalFor(error);
        }
        return readDetail(tx, id);
      }),

    // Cancelling twice is not an error; the meetup is simply cancelled.
    cancel: (userId: string, id: string) =>
      db.withUser(userId, async (tx) => {
        await tx.query(`update public.meetups set status = 'cancelled' where id = $1`, [id]);
        const meetup = await readDetail(tx, id);
        if (meetup.createdBy !== userId) {
          throw new Refused('not_creator', 'Only the person who created this meetup can cancel it');
        }
        return meetup;
      }),

    // An existing RSVP is left alone, so repeating the request always succeeds.
    rsvp: (userId: string, id: string) =>
      db.withUser(userId, async (tx) => {
        await readDetail(tx, id); // not found, if this user can't see it
        try {
          await tx.query(
            `insert into public.rsvps (meetup_id)
             select $1 where not exists (
               select 1 from public.rsvps where meetup_id = $1 and user_id = $2)
             on conflict do nothing`,
            [id, userId],
          );
        } catch (error) {
          throw refusalFor(error);
        }
        return readDetail(tx, id);
      }),

    withdraw: (userId: string, id: string) =>
      db.withUser(userId, async (tx) => {
        await tx.query('delete from public.rsvps where meetup_id = $1 and user_id = $2', [id, userId]);
        return readDetail(tx, id);
      }),
  };
}
