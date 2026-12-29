-- =========================================================================
-- SEPARATE WORSHIP TEAM AUTH FROM BJC CHURCH APP AUTH
-- Run this once in Supabase SQL Editor to give the Worship Team App its own
-- dedicated login table (public.worship_team_auth), completely independent
-- from public.church_members_auth used by the BJC Church App.
-- =========================================================================

create table if not exists public.worship_team_auth (
  id text primary key,
  username text not null unique,
  name text not null,
  email text,
  role text default 'worship_member',
  role_title text,
  avatar text,
  bio text,
  salt text not null,
  password_hash text not null,
  failed_attempts int default 0,
  lockout_until timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.worship_team_auth enable row level security;

drop policy if exists "Allow all on worship_team_auth" on public.worship_team_auth;
create policy "Allow all on worship_team_auth"
  on public.worship_team_auth
  for all
  using (true)
  with check (true);

grant all on table public.worship_team_auth to anon, authenticated;

-- Copy ONLY active Worship Team accounts (those present in public.team_members)
-- Leave BJC Church App accounts in church_members_auth completely untouched.
insert into public.worship_team_auth (
  id, username, name, email, role, role_title, avatar, bio,
  salt, password_hash, failed_attempts, lockout_until, created_at, updated_at
)
select
  c.id,
  c.username,
  t.name,
  coalesce(t.email, c.email),
  case
    when lower(c.username) = 'quopiem' then 'worship_super_admin'
    when c.role = 'worship_super_admin' then 'worship_super_admin'
    when c.role = 'worship_admin' then 'worship_admin'
    else 'worship_member'
  end as role,
  coalesce(t.role_title, c.role_title),
  coalesce(t.avatar, c.avatar),
  c.bio,
  c.salt,
  c.password_hash,
  coalesce(c.failed_attempts, 0),
  c.lockout_until,
  c.created_at,
  c.updated_at
from public.church_members_auth c
inner join public.team_members t on t.id = c.id
on conflict (id) do nothing;

-- Enable Realtime on worship_team_auth
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'worship_team_auth'
  ) then
    alter publication supabase_realtime add table public.worship_team_auth;
  end if;
end $$;
