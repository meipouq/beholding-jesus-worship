-- Run once after supabase_recovery_email.sql. No existing accounts are rewritten.
begin;
create table if not exists worship_private.google_identities (
  subject text primary key,
  account_id text not null unique references public.worship_team_auth(id) on delete cascade,
  email text not null unique,
  initial_salt text,
  linked_at timestamptz not null default now()
);
create table if not exists worship_private.google_used_nonces (
  nonce text primary key,
  used_at timestamptz not null default now()
);
alter table worship_private.google_identities enable row level security;
alter table worship_private.google_used_nonces enable row level security;
revoke all on worship_private.google_identities, worship_private.google_used_nonces from public,anon,authenticated;

create or replace function public.worship_google(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  op text := p->>'op';
  sid text := p->>'session';
  subject_id text := p->>'subject';
  address text := lower(trim(p->>'email'));
  who public.worship_team_auth%rowtype;
  member public.team_members%rowtype;
  identity_row worship_private.google_identities%rowtype;
  result jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'server only'; end if;
  if op='ready' then return '{"ready":true}'; end if;
  if op in ('status','link','preview') then
    select a.* into who from public.worship_team_auth a join worship_private.sessions s on a.id=s.account_id
      where s.digest=sid and s.expires_at>now() and a.id=p->>'actor' for update of a,s;
    if who.id is null then return '{"error":"session"}'; end if;
    select * into identity_row from worship_private.google_identities where account_id=who.id;
    if op='status' then
      return jsonb_build_object('email',identity_row.email,'hasPassword',identity_row.initial_salt is distinct from who.salt);
    end if;
    if identity_row.subject is not null then return '{"error":"linked"}'; end if;
    if op='link' and (who.password_hash is distinct from p->>'expected' or who.lockout_until>now())
      then return '{"error":"password"}'; end if;
  elsif op in ('signin','register') then
    if exists(select from worship_private.sessions where digest=sid and expires_at>now())
      then return '{"error":"signed_in"}'; end if;
  else return '{"error":"invalid"}'; end if;

  if coalesce(subject_id,'')='' or coalesce(address,'')='' or coalesce(p->>'nonce','') !~ '^[0-9a-f]{64}$'
    then return '{"error":"invalid"}'; end if;
  perform pg_advisory_xact_lock(hashtext(subject_id));
  if exists(select from worship_private.google_used_nonces where nonce=p->>'nonce')
    then return '{"error":"expired"}'; end if;

  select * into identity_row from worship_private.google_identities where subject=subject_id;
  if identity_row.subject is not null then
    -- Only Google's stable subject identifies a returning user. Never match by email.
    if op<>'signin' then return '{"error":"linked"}'; end if;
    select * into strict who from public.worship_team_auth where id=identity_row.account_id for update;
    if who.lockout_until>now() then return '{"error":"locked"}'; end if;
    select * into strict member from public.team_members where id=who.id;
    delete from worship_private.sessions where expires_at<=now();
    insert into worship_private.sessions(digest,account_id) values(p->>'next',who.id);
    result:=jsonb_build_object('user',to_jsonb(member)||jsonb_build_object(
      'username',who.username,'role',worship_private.account_role(who.role)));
  else
    if exists(select from worship_private.google_identities where email=address)
      or exists(select from worship_private.recovery where lower(email)=address and account_id is distinct from who.id)
      or exists(select from public.worship_team_auth where lower(trim(email))=address and id is distinct from who.id)
      or exists(select from public.team_members where lower(trim(email))=address and id is distinct from who.id)
      then return '{"error":"existing"}'; end if;
    if op in ('signin','preview') then return '{"pending":true}'; end if;
    if op='register' then
      -- Reuse the member-only registration path and atomically bind the verified identity.
      result:=public.worship_accounts(p);
      if result ? 'error' then return result; end if;
      insert into worship_private.recovery(account_id,email,verified_at) values(p->>'target',address,now());
      insert into worship_private.google_identities(subject,account_id,email,initial_salt)
        values(subject_id,p->>'target',address,p->>'salt');
    else
      insert into worship_private.google_identities(subject,account_id,email) values(subject_id,who.id,address);
      result:=jsonb_build_object('email',address,'hasPassword',true);
    end if;
  end if;
  delete from worship_private.google_used_nonces where used_at<now()-interval '1 day';
  insert into worship_private.google_used_nonces(nonce) values(p->>'nonce');
  return result;
exception when unique_violation then return '{"error":"duplicate"}';
end $$;
revoke all on function public.worship_google(jsonb) from public,anon,authenticated;
grant execute on function public.worship_google(jsonb) to service_role;
commit;
