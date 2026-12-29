-- The creator may edit a meetup's title, start and meeting point until it is
-- cancelled or starts.

-- May the current user edit this meetup right now?
--
-- The row lock makes an edit take turns with a cancel, an RSVP or another edit:
--   * cancel first: this waits, re-reads the row, sees 'cancelled', refuses.
--   * edit first: the cancel waits, then cancels the edited meetup.
-- SECURITY DEFINER for the same reason as app.can_rsvp. Anyone but the creator
-- gets a plain "false" and learns nothing about the meetup's state.
create function app.can_edit(p_meetup_id uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  m record;
begin
  if not exists (
    select 1 from public.meetups x
    where x.id = p_meetup_id and x.created_by = auth.uid() and app.is_member(x.group_id, auth.uid())
  ) then
    return false;
  end if;

  select status, starts_at into m from public.meetups where id = p_meetup_id for no key update;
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
grant execute on function app.can_edit(uuid) to meetup_server;

-- Rules about what changed need the old row, which a policy can't see. They
-- hold for every role. A cancel changes only the status, so it still works
-- after the start.
create function app.check_meetup_edit() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.id, new.group_id, new.created_by) is distinct from (old.id, old.group_id, old.created_by) then
    raise exception 'a meetup keeps its group and creator' using errcode = '23514';
  end if;
  if (new.title, new.starts_at) is distinct from (old.title, old.starts_at) then
    if old.status = 'cancelled' then
      raise exception 'meetup is cancelled' using errcode = 'MT001';
    elsif old.starts_at <= clock_timestamp() then
      raise exception 'meetup has started' using errcode = 'MT002';
    end if;
  end if;
  if new.starts_at <> old.starts_at and new.starts_at <= clock_timestamp() then
    raise exception 'the new start is in the past' using errcode = 'MT003';
  end if;
  return new;
end
$$;
create trigger check_meetup_edit before update on public.meetups
  for each row execute function app.check_meetup_edit();

grant update (title, starts_at)      on public.meetups       to meetup_server;
grant update (place_name, lat, lng)  on public.meetup_points to meetup_server;

create policy "only the creator edits" on public.meetups
  for update to meetup_server
  using (
    created_by = (select auth.uid())
    and app.is_member(group_id, (select auth.uid()))
    and status = 'scheduled'
  )
  with check (created_by = (select auth.uid()) and status = 'scheduled');

-- The trigger on meetup_points then moves the approximate area to match.
create policy "only the creator moves the exact point" on public.meetup_points
  for update to meetup_server
  using (app.can_edit(meetup_id))
  with check (app.can_edit(meetup_id));
