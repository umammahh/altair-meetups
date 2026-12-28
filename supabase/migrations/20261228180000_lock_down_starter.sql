-- Supabase grants anon and authenticated every privilege on public tables by
-- default, so RLS would be the only barrier. RLS hides rows, not columns, and
-- users.home_lat / home_lng must be unreadable in every row. Take everything
-- away, then grant back only the columns this feature needs.

revoke all on public.users, public.groups, public.group_memberships
  from anon, authenticated;

alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- The write server's own role. It has no password and cannot log in until
-- scripts/setup-env.mjs gives it a random password on this machine.
-- Roles outlive a database reset, hence the check.
do $$
begin
  if not exists (select from pg_roles where rolname = 'meetup_server') then
    create role meetup_server nologin noinherit nobypassrls;
  end if;
end
$$;

grant usage on schema public, auth to meetup_server;

-- Helpers for policies. This schema is not exposed through the API.
create schema app;
grant usage on schema app to authenticated, meetup_server;

-- SECURITY DEFINER so a policy can check membership without recursing into
-- group_memberships' own policy.
create function app.is_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_memberships gm
    where gm.group_id = p_group_id and gm.user_id = p_user_id
  );
$$;

create function app.shares_group(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.group_memberships mine
    join public.group_memberships theirs using (group_id)
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  );
$$;

grant execute on function app.is_member(uuid, uuid), app.shares_group(uuid)
  to authenticated, meetup_server;

-- Never add home_lat or home_lng here.
grant select (id, display_name)    on public.users             to authenticated, meetup_server;
grant select (id, name)            on public.groups            to authenticated, meetup_server;
grant select (group_id, user_id)   on public.group_memberships to authenticated, meetup_server;

create policy "read self and people in my groups" on public.users
  for select to authenticated, meetup_server
  using (id = (select auth.uid()) or app.shares_group(id));

create policy "read my groups" on public.groups
  for select to authenticated, meetup_server
  using (app.is_member(id, (select auth.uid())));

create policy "read my own memberships" on public.group_memberships
  for select to authenticated, meetup_server
  using (user_id = (select auth.uid()));
