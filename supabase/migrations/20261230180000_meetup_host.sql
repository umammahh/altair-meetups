-- The name of a meetup's creator, shown to the group as its host. PostgREST
-- offers it as an extra column on meetups.
--
-- It runs as the caller and looks the meetup up again, so row-level security
-- still applies: a made-up row, or a meetup in someone else's group, gives
-- null. So does a creator who has left the group, even to people who know them
-- from another one, just as leaving hides them from the attendees.
create function public.host_name(m public.meetups) returns text
language sql stable security invoker set search_path = ''
as $$
  select u.display_name
  from public.meetups x
  join public.users u on u.id = x.created_by
  where x.id = m.id and app.is_member(x.group_id, x.created_by);
$$;
revoke all on function public.host_name(public.meetups) from public, anon;
grant execute on function public.host_name(public.meetups) to authenticated, meetup_server;
