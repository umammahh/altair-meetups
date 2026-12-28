create table public.rsvps (
  meetup_id   uuid not null references public.meetups (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (meetup_id, user_id)  -- one RSVP per member per meetup
);
create index rsvps_user_id_idx on public.rsvps (user_id);

-- May the current user RSVP to this meetup right now?
--
-- FOR SHARE makes an RSVP and a cancel of the same meetup take turns:
--   * cancel first: this waits, re-reads the row, sees 'cancelled', refuses.
--   * RSVP first: the cancel waits, and the RSVP stays on a cancelled meetup.
-- clock_timestamp() rather than now(), because the wait may cross the start.
--
-- SECURITY DEFINER because locking a row needs update rights, which members
-- do not have. Non-members get a plain "false", the same as for a meetup that
-- does not exist; only members learn that it is cancelled or started.
create function app.can_rsvp(p_meetup_id uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  m record;
begin
  if not exists (
    select 1 from public.meetups x
    where x.id = p_meetup_id and app.is_member(x.group_id, auth.uid())
  ) then
    return false;
  end if;

  select status, starts_at into m from public.meetups where id = p_meetup_id for share;
  if not found then
    return false;
  elsif m.status = 'cancelled' then
    raise exception 'meetup is cancelled' using errcode = 'MT001';
  elsif m.starts_at <= clock_timestamp() then
    raise exception 'meetup has started' using errcode = 'MT002';
  end if;
  return true;
end
$$;
grant execute on function app.can_rsvp(uuid) to meetup_server;

alter table public.rsvps enable row level security;

grant select on public.rsvps to authenticated, meetup_server;
grant insert (meetup_id), delete on public.rsvps to meetup_server;

-- An attendee is a current group member, so someone who has left the group is
-- no longer listed. The subquery runs under the meetups policy.
create policy "members read who is going" on public.rsvps
  for select to authenticated, meetup_server
  using (exists (
    select 1 from public.meetups m
    where m.id = meetup_id and app.is_member(m.group_id, user_id)
  ));

create policy "members RSVP for themselves while it is open" on public.rsvps
  for insert to meetup_server
  with check (user_id = (select auth.uid()) and app.can_rsvp(meetup_id));

-- No status or time check: withdrawing works after a cancel or the start.
create policy "members withdraw their own RSVP" on public.rsvps
  for delete to meetup_server
  using (user_id = (select auth.uid()));

-- The visibility decision: an RSVP to this meetup reveals this meetup's exact
-- point, and nothing else's.
create policy "attendees read the exact point" on public.meetup_points
  for select to authenticated, meetup_server
  using (exists (
    select 1 from public.rsvps r
    where r.meetup_id = meetup_points.meetup_id and r.user_id = (select auth.uid())
  ));
