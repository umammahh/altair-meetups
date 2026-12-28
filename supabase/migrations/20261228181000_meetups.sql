-- Meetups. What every group member may see lives in `meetups` and
-- `meetup_areas`; the exact spot lives alone in `meetup_points`, because RLS
-- can hide a row but not a column.

create table public.meetups (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  created_by  uuid not null default auth.uid() references public.users (id) on delete cascade,
  title       text not null
              check (title = btrim(title) and char_length(title) between 1 and 80),
  starts_at   timestamptz not null check (isfinite(starts_at)),
  status      text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_at  timestamptz not null default now()
);
create index meetups_group_id_starts_at_idx on public.meetups (group_id, starts_at);

-- PRIVATE until RSVP: the exact coordinates and the place name.
create table public.meetup_points (
  meetup_id   uuid primary key references public.meetups (id) on delete cascade,
  place_name  text not null
              check (place_name = btrim(place_name) and char_length(place_name) between 1 and 120),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180)
);

-- What any group member may see. Only the trigger below writes it, so it is
-- always derived from the exact point and cannot be supplied by a caller.
create table public.meetup_areas (
  meetup_id   uuid primary key references public.meetups (id) on delete cascade,
  center_lat  double precision not null,
  center_lng  double precision not null,
  radius_m    integer not null check (radius_m >= 300)
);

-- The approximate area for a point.
--   * The world is divided into 600 m squares, counted outwards from the
--     equator. Every point in a square gives exactly the same circle, so
--     neither the circle nor repeated meetups narrow the spot any further.
--   * The centre sits 50 m outside the square, on the equator side, so it can
--     never be the exact point. The equator side also never crosses a pole.
--   * The farthest corner is sqrt(650^2 + 300^2) = 716 m away, so a 750 m
--     circle always contains the point.
-- Anyone who knows this method learns the 600 m square, which still contains
-- a full 300 m radius circle.
create function app.approximate_area(p_lat double precision, p_lng double precision)
returns table (center_lat double precision, center_lng double precision, radius_m integer)
language plpgsql immutable strict set search_path = ''
as $$
declare
  cell_m    constant double precision := 600;
  outside_m constant double precision := 50;
  m_per_deg constant double precision := 111195;
  hemisphere double precision := case when p_lat < 0 then -1 else 1 end;
  row_mid_m  double precision;
  columns    double precision;
  col        double precision;
begin
  row_mid_m := (floor(abs(p_lat) * m_per_deg / cell_m) + 0.5) * cell_m;
  -- Whole columns only, so squares do not split at the date line.
  columns := greatest(1, floor(360 * m_per_deg * cosd(row_mid_m / m_per_deg) / cell_m));
  col := floor((p_lng + 180) / 360 * columns);
  if col >= columns then col := 0; end if;  -- 180 and -180 are the same line

  center_lat := hemisphere * (row_mid_m - cell_m / 2 - outside_m) / m_per_deg;
  center_lng := (col + 0.5) * 360 / columns - 180;
  radius_m := 750;
  return next;
end
$$;

create function app.set_meetup_area() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.meetup_areas (meetup_id, center_lat, center_lng, radius_m)
  select new.meetup_id, a.center_lat, a.center_lng, a.radius_m
  from app.approximate_area(new.lat, new.lng) a
  on conflict (meetup_id) do update
    set center_lat = excluded.center_lat,
        center_lng = excluded.center_lng,
        radius_m   = excluded.radius_m;
  return null;
end
$$;
create trigger set_meetup_area after insert or update on public.meetup_points
  for each row execute function app.set_meetup_area();

-- Cancelling is final, for every role including the owner.
create function app.keep_cancelled() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'a cancelled meetup cannot be reopened' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger keep_cancelled before update on public.meetups
  for each row execute function app.keep_cancelled();

alter table public.meetups       enable row level security;
alter table public.meetup_points enable row level security;
alter table public.meetup_areas  enable row level security;

-- Signed-in users only read. The server can also create and cancel, but is
-- not allowed to set created_by, status on create, or an area.
grant select on public.meetups, public.meetup_points, public.meetup_areas
  to authenticated, meetup_server;
grant insert (group_id, title, starts_at)        on public.meetups       to meetup_server;
grant update (status)                            on public.meetups       to meetup_server;
grant insert (meetup_id, place_name, lat, lng)   on public.meetup_points to meetup_server;

create policy "members read their groups' meetups" on public.meetups
  for select to authenticated, meetup_server
  using (app.is_member(group_id, (select auth.uid())));

create policy "members create future meetups as themselves" on public.meetups
  for insert to meetup_server
  with check (
    created_by = (select auth.uid())
    and app.is_member(group_id, (select auth.uid()))
    and status = 'scheduled'
    and starts_at > clock_timestamp()
  );

create policy "only the creator cancels" on public.meetups
  for update to meetup_server
  using (
    created_by = (select auth.uid())
    and app.is_member(group_id, (select auth.uid()))
    and status = 'scheduled'
  )
  with check (created_by = (select auth.uid()) and status = 'cancelled');

-- These subqueries run under the meetups policy, so they imply membership.
create policy "members read the approximate area" on public.meetup_areas
  for select to authenticated, meetup_server
  using (exists (select 1 from public.meetups m where m.id = meetup_id));

create policy "creators read the exact point" on public.meetup_points
  for select to authenticated, meetup_server
  using (exists (
    select 1 from public.meetups m
    where m.id = meetup_id and m.created_by = (select auth.uid())
  ));

create policy "creators set the exact point" on public.meetup_points
  for insert to meetup_server
  with check (exists (
    select 1 from public.meetups m
    where m.id = meetup_id and m.created_by = (select auth.uid())
  ));
