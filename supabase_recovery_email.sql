-- Worship account and recovery cutover. Use with the new server build only.
-- Review the existing administrator list and take a backup before running.
-- The old app loses direct access to account and directory records at commit.
begin;
set local lock_timeout = '5s';
lock table public.worship_team_auth, public.team_members in share row exclusive mode;
create schema if not exists worship_private;
revoke all on schema worship_private from public, anon, authenticated;

create table if not exists worship_private.recovery (
  account_id text primary key,
  email text unique,
  verified_at timestamptz,
  pending_email text,
  link_id text,
  link_proof text,
  link_expires timestamptz,
  link_sent timestamptz,
  reset_id text,
  reset_proof text,
  reset_expires timestamptz,
  reset_sent timestamptz,
  password_ticket text,
  failed integer not null default 0,
  locked_until timestamptz
);
revoke all on worship_private.recovery from public, anon, authenticated;

-- Bind to the same account table the app uses. Only snapshot old links once.
-- Imported addresses need verification with the current password before a reset.
do $$
declare
  source regclass := to_regclass('public.worship_team_auth');
begin
  if source is null then raise exception 'Worship accounts are missing'; end if;
  if exists (select from pg_constraint where conrelid='worship_private.recovery'::regclass and conname='recovery_account_fk' and confrelid<>source)
    then raise exception 'Recovery must use dedicated worship accounts'; end if;
  if not exists (select 1 from pg_constraint where conrelid='worship_private.recovery'::regclass and conname='recovery_account_fk') then
    execute format('alter table worship_private.recovery add constraint recovery_account_fk foreign key (account_id) references %s(id) on delete cascade',source);
    execute format($copy$
      insert into worship_private.recovery(account_id,email)
      select id,email from (
        select id,email,count(*) over(partition by email) as uses from (
          select a.id,lower(trim(case when a.email like '%%@%%' and lower(trim(a.email)) not like '%%@beholdingjesus.org'
            then a.email else m.email end)) as email
          from %s a join public.team_members m on m.id=a.id
        ) addresses
      ) candidates where uses=1 and email like '%%@%%.%%' and email not like '%%@beholdingjesus.org'
      on conflict do nothing
    $copy$,source);
  end if;
end $$;

-- Accessible only to the server. Every action locks the account and its recovery state.
create or replace function public.worship_recovery(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  source regclass;
  op text := p->>'op';
  ident text := p->>'identifier';
  uid text := p->>'id';
  destination text := p->>'email';
  acct record;
  r worship_private.recovery%rowtype;
  t timestamptz := clock_timestamp();
  linking boolean := op in ('link','confirm','bad_password');
  invalid jsonb := '{"error":"invalid"}'::jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'server only'; end if;
  select confrelid::regclass into source from pg_constraint
    where conrelid='worship_private.recovery'::regclass and conname='recovery_account_fk';
  if op='reset' then
    if position('@' in ident)>0 then
      select account_id into uid from worship_private.recovery where email=ident;
    else
      execute format('select id from %s where lower(username)=$1',source) into uid using ident;
    end if;
  elsif op in ('confirm','verify') then
    select account_id into uid from worship_private.recovery
      where case when linking then link_id=p->>'challenge' else reset_id=p->>'challenge' end;
  elsif op='finish' then
    select account_id into uid from worship_private.recovery where password_ticket=p->>'ticket';
  end if;
  if uid is null then return invalid; end if;
  execute format('select id,username,salt,password_hash from %s where id=$1 for update',source) into acct using uid;
  if acct.id is null or not exists(select 1 from public.team_members where id=uid) then return invalid; end if;
  insert into worship_private.recovery(account_id) values(uid) on conflict do nothing;
  select * into r from worship_private.recovery where account_id=uid for update;
  if r.locked_until>t then return '{"error":"locked"}'; end if;
  if linking or op='credentials' then
    if not exists(select from worship_private.sessions where digest=p->>'session' and account_id=uid and expires_at>t)
      then return '{"error":"session"}'; end if;
  end if;
  if op='credentials' then
    return jsonb_build_object('hash',acct.password_hash,'salt',acct.salt);
  end if;
  if op in ('link','reset') then
    if linking then
      if acct.password_hash is distinct from p->>'hash' then return invalid; end if;
      if r.link_sent>t-interval '60 seconds' then return '{"error":"wait"}'; end if;
      update worship_private.recovery set pending_email=destination,link_id=p->>'challenge',
        link_proof=(p->>'proof')||acct.password_hash,link_sent=t,link_expires=t+interval '10 minutes' where account_id=uid;
    else
      if r.verified_at is null or r.email is null or (position('@' in ident)>0 and r.email<>ident) then return invalid; end if;
      if r.reset_sent>t-interval '60 seconds' then return '{"error":"wait"}'; end if;
      destination:=r.email;
      update worship_private.recovery set reset_id=p->>'challenge',password_ticket=null,
        reset_proof=(p->>'proof')||acct.password_hash,reset_sent=t,reset_expires=t+interval '10 minutes' where account_id=uid;
    end if;
    return jsonb_build_object('email',destination,'username',acct.username);
  end if;
  if op in ('verify','finish') and r.verified_at is null then return invalid; end if;
  if op='finish' then
    if r.password_ticket is null or r.password_ticket<>p->>'ticket' or r.reset_expires<=t
      or r.reset_proof is distinct from acct.password_hash then return invalid; end if;
    execute format('update %s set salt=$1,password_hash=$2,updated_at=now(),failed_attempts=0,lockout_until=null where id=$3',source)
      using p->>'salt',p->>'hash',uid;
    update worship_private.recovery set password_ticket=null,reset_id=null,reset_proof=null,
      link_id=null,link_proof=null,pending_email=null,failed=0,verified_at=coalesce(verified_at,t) where account_id=uid;
    return jsonb_build_object('username',acct.username);
  end if;
  if op='confirm' then
    if r.link_id is distinct from p->>'challenge' or r.link_expires<=t or uid is distinct from p->>'account' then return invalid; end if;
    if r.link_proof=(p->>'proof')||acct.password_hash then
      update worship_private.recovery set email=r.pending_email,verified_at=t,pending_email=null,
        link_id=null,link_proof=null,reset_id=null,reset_proof=null,password_ticket=null,failed=0 where account_id=uid;
      return jsonb_build_object('email',r.pending_email,'previous',case when r.verified_at is not null then r.email end);
    end if;
  elsif op='verify' then
    if r.reset_id is distinct from p->>'challenge' or r.reset_expires<=t then return invalid; end if;
    if r.reset_proof=(p->>'proof')||acct.password_hash then
      update worship_private.recovery set reset_id=null,reset_proof=acct.password_hash,
        password_ticket=p->>'ticket',reset_expires=t+interval '10 minutes',failed=0 where account_id=uid;
      return jsonb_build_object('username',acct.username);
    end if;
  elsif op<>'bad_password' then return invalid;
  end if;
  if r.failed>=4 then
    update worship_private.recovery set failed=0,locked_until=t+interval '15 minutes',link_id=null,
      pending_email=null,link_proof=null,reset_id=null,reset_proof=null,password_ticket=null where account_id=uid;
    return '{"error":"locked"}';
  end if;
  update worship_private.recovery set failed=failed+1 where account_id=uid;
  return invalid;
exception when unique_violation then return '{"error":"unavailable"}';
end $$;
revoke all on function public.worship_recovery(jsonb) from public, anon, authenticated;
grant execute on function public.worship_recovery(jsonb) to service_role;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='worship_private.recovery'::regclass
    and conname='recovery_account_fk' and confrelid='public.worship_team_auth'::regclass)
    then raise exception 'Install dedicated Worship recovery first'; end if;
  if not exists(select from public.worship_team_auth where role in ('worship_super_admin','super_admin'))
    or exists(select from public.worship_team_auth where lower(username)='quopiem' and coalesce(role,'') not in ('worship_super_admin','super_admin'))
    then raise exception 'Review existing owner role before cutover'; end if;
  if exists(select from public.worship_team_auth where password_hash is null or salt is null
    or password_hash !~ '^(scrypt-v1:)?[0-9a-f]{64}$' or password_hash ~ '^0{56}')
    then raise exception 'Review unsupported legacy password records before cutover'; end if;
  if not exists (select from public.worship_team_auth)
    or exists (select from public.worship_team_auth a left join public.team_members m on m.id=a.id where m.id is null)
    then raise exception 'Check dedicated accounts and missing directory profiles before cutover'; end if;
end $$;
create unique index if not exists worship_login_unique on public.worship_team_auth(lower(username));
-- Preserve stored roles. Never grant authority based on a username or title.
create table if not exists worship_private.sessions (
  digest text primary key,
  account_id text not null references public.worship_team_auth(id) on delete cascade,
  expires_at timestamptz not null default now()+interval '30 days'
);
revoke all on worship_private.sessions from public,anon,authenticated;
create index if not exists worship_session_owner on worship_private.sessions(account_id);
create or replace function worship_private.expire_sessions()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from worship_private.sessions where account_id=new.id;
  return new;
end $$;
drop trigger if exists worship_password_changed on public.worship_team_auth;
create trigger worship_password_changed after update of password_hash on public.worship_team_auth
 for each row when (old.password_hash is distinct from new.password_hash)
 execute function worship_private.expire_sessions();

create or replace function worship_private.account_role(value text)
returns text language sql immutable set search_path='' as $$
  select case when value in ('worship_super_admin','super_admin') then 'super_admin'
    when value in ('worship_admin','admin') then 'admin' else 'ministry_member' end
$$;

-- A code is bound to the current session, requested action and target login.
create table if not exists worship_private.account_codes (
  session_digest text primary key references worship_private.sessions(digest) on delete cascade,
  account_id text not null references public.worship_team_auth(id) on delete cascade,
  destination text not null,
  purpose text not null,
  challenge text not null,
  proof text not null,
  issued timestamptz not null,
  expires timestamptz not null,
  attempts int not null default 0
);
revoke all on worship_private.account_codes from public,anon,authenticated;

create or replace function worship_private.check_code(p jsonb, target_id text)
returns jsonb language plpgsql set search_path='' as $$
declare
  sid text := p->>'session';
  purpose_name text := p->>'op';
  dest text;
  c worship_private.account_codes%rowtype;
  t timestamptz;
  invalid jsonb := '{"error":"code"}';
begin
  perform 1 from worship_private.sessions where digest=sid and account_id=p->>'actor'
    and expires_at>clock_timestamp() for update;
  if not found then return '{"error":"session"}'; end if;
  select email into dest from worship_private.recovery where account_id=target_id and verified_at is not null;
  if dest is null then return '{"error":"unverified"}'; end if;
  select * into c from worship_private.account_codes where session_digest=sid for update;
  t:=clock_timestamp();
  if p->>'issue'='true' then
    if c.issued>t-interval '30 seconds' then return '{"error":"wait"}'; end if;
    delete from worship_private.account_codes where session_digest=sid;
    insert into worship_private.account_codes(session_digest,account_id,destination,purpose,challenge,proof,issued,expires)
      values(sid,target_id,dest,purpose_name,p->>'challenge',p->>'proof',t,t+interval '90 seconds');
    return jsonb_build_object('sendTo',dest,'expires',t+interval '90 seconds');
  end if;
  if c.challenge is null or c.challenge is distinct from p->>'challenge' or c.account_id<>target_id
    or c.purpose<>purpose_name or c.destination<>dest or c.expires<=t or c.attempts>=5 then return invalid; end if;
  if c.proof is distinct from p->>'proof' then
    update worship_private.account_codes set attempts=attempts+1 where session_digest=sid;
    return invalid;
  end if;
  delete from worship_private.account_codes where session_digest=sid;
  return null;
end $$;

alter table public.team_members add column if not exists availability_start date,
  add column if not exists availability_end date, add column if not exists availability_note text;

create or replace function public.worship_accounts(p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  op text := p->>'op';
  login_name text := p->>'username';
  sid text := p->>'session';
  target text := p->>'target';
  profile jsonb := p->'profile';
  actor public.worship_team_auth%rowtype;
  other public.worship_team_auth%rowtype;
  member public.team_members%rowtype;
  level text;
  denied jsonb := '{"error":"forbidden"}';
  invalid jsonb := '{"error":"invalid"}';
  challenge_result jsonb;
  active_session boolean;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'server only'; end if;
  if op='version' then return '{"version":2}'; end if;
  select exists(select from worship_private.sessions where digest=sid and expires_at>now()) into active_session;
  if op='register' and active_session then return '{"error":"signed_in"}'; end if;
  if op='available' then
    return jsonb_build_object('available',login_name<>'quopiem' and not exists(
      select from public.worship_team_auth where lower(username)=login_name));
  end if;
  if op='logout' then
    delete from worship_private.sessions where digest=sid;
    return '{}'::jsonb;
  end if;
  if op='register' then
    if login_name='quopiem' or login_name !~ '^[a-z0-9_.]{3,25}$' then return denied; end if;
    insert into public.team_members(id,name,email,avatar,role_title,vocal_range,instrument)
    values(target,profile->>'name',login_name||'@beholdingjesus.org',profile->>'avatar',
      profile->>'role_title',profile->>'vocal_range',profile->>'instrument') returning * into member;
    insert into public.worship_team_auth(id,username,name,email,avatar,role_title,role,password_hash,salt)
      values(target,login_name,member.name,member.email,member.avatar,member.role_title,'worship_member',p->>'hash',p->>'salt')
      returning * into actor;
  elsif op in ('credentials','login','failed') then
    select * into actor from public.worship_team_auth where lower(username)=login_name for update;
    if actor.id is null or actor.lockout_until>now() then return invalid; end if;
    if op='credentials' then return jsonb_build_object('salt',actor.salt,'hash',actor.password_hash); end if;
    if actor.password_hash is distinct from p->>'expected' then return invalid; end if;
    if op='failed' then
      update public.worship_team_auth set failed_attempts=(coalesce(failed_attempts,0)+1)%5,
        lockout_until=case when coalesce(failed_attempts,0)>=4 then now()+interval '15 minutes' end
        where id=actor.id;
      return invalid;
    end if;
    if active_session or coalesce(p->>'actor','')<>'' or p->>'issue'='false' then
      challenge_result:=worship_private.check_code(p,actor.id);
      if challenge_result is not null then return challenge_result; end if;
    end if;
    update public.worship_team_auth set failed_attempts=0,lockout_until=null,
      password_hash=coalesce(p->>'hash',password_hash),salt=coalesce(p->>'salt',salt) where id=actor.id;
  else
    select a.* into actor from public.worship_team_auth a join worship_private.sessions s
      on s.account_id=a.id where s.digest=sid and s.expires_at>now() and a.id=p->>'actor' for update of a;
    if actor.id is null or not exists(select from worship_private.sessions where digest=sid and expires_at>now())
      then return '{"error":"session"}'; end if;
  end if;
  level:=worship_private.account_role(actor.role);
  if op in ('register','login','change') then
    if op='change' then
      if lower(actor.username) is distinct from login_name or actor.password_hash is distinct from p->>'expected' then return invalid; end if;
      challenge_result:=worship_private.check_code(p,actor.id);
      if challenge_result is not null then return challenge_result; end if;
      update public.worship_team_auth set password_hash=p->>'hash',salt=p->>'salt',updated_at=now(),
        failed_attempts=0,lockout_until=null where id=actor.id;
    end if;
    select * into strict member from public.team_members where id=actor.id;
    delete from worship_private.sessions where digest=sid or expires_at<=now();
    insert into worship_private.sessions(digest,account_id) values(p->>'next',actor.id);
    return jsonb_build_object('user',to_jsonb(member)||jsonb_build_object('username',actor.username,'role',level));
  end if;
  if op='me' then
    return jsonb_build_object('role',level,'username',actor.username,
      'recoveryVerified',exists(select from worship_private.recovery where account_id=actor.id and verified_at is not null),'badges',
      (select coalesce(jsonb_object_agg(id,worship_private.account_role(role)),'{}'::jsonb)
       from public.worship_team_auth where worship_private.account_role(role)<>'ministry_member'));
  end if;
  if op='directory' then
    return jsonb_build_object('members',(select coalesce(jsonb_agg(case when level='ministry_member' and m.id<>actor.id
      then (to_jsonb(m)-'phone'-'notes')||'{"email":""}'::jsonb else to_jsonb(m) end order by m.created_at),'[]'::jsonb)
      from public.team_members m));
  end if;
  if op='photo' then
    update public.team_members set avatar=p->>'avatar' where id=actor.id;
    return '{}'::jsonb;
  end if;
  if level='ministry_member' and (op<>'save' or target is distinct from actor.id) then return denied; end if;
  if op='list' then
    return jsonb_build_object('accounts',(select jsonb_agg(jsonb_build_object(
      'id',a.id,'username',a.username,'name',m.name,'email',m.email,'avatar',m.avatar,'role_title',m.role_title,
      'role',worship_private.account_role(a.role),'failed_attempts',a.failed_attempts,'lockout_until',a.lockout_until,
      'created_at',a.created_at,'updated_at',a.updated_at) order by a.created_at)
      from public.worship_team_auth a join public.team_members m on m.id=a.id));
  end if;
  select * into other from public.worship_team_auth where id=target for update;
  if target<>actor.id and (worship_private.account_role(other.role)='super_admin' or
    (worship_private.account_role(other.role)='admin' and level<>'super_admin')) then return denied; end if;
  if op='save' then
    insert into public.team_members(id,name,email,avatar,role_title,vocal_range,instrument,availability,notes,phone,availability_start,availability_end,availability_note)
      values(target,profile->>'name',coalesce(profile->>'email',''),profile->>'avatar',profile->>'role_title',
        profile->>'vocal_range',profile->>'instrument',profile->>'availability',profile->>'notes',profile->>'phone',
        (profile->>'availability_start')::date,(profile->>'availability_end')::date,profile->>'availability_note')
    on conflict(id) do update set name=excluded.name,email=excluded.email,avatar=excluded.avatar,
      role_title=excluded.role_title,vocal_range=excluded.vocal_range,instrument=excluded.instrument,
      availability=excluded.availability,availability_start=excluded.availability_start,
      availability_end=excluded.availability_end,availability_note=excluded.availability_note,notes=excluded.notes,phone=excluded.phone;
    return '{}'::jsonb;
  end if;
  if target=actor.id then return denied; end if;
  if op='role' and level='super_admin' and other.id is not null then
    update public.worship_team_auth set role=case when p->>'promote'='true' then 'worship_admin' else 'worship_member' end,
      updated_at=now() where id=target;
    return '{}'::jsonb;
  elsif op='reset_member' then
    if other.id is null then return denied; end if;
    update public.worship_team_auth set password_hash=p->>'hash',salt=p->>'salt',failed_attempts=0,
      lockout_until=null,updated_at=now() where id=target;
    return jsonb_build_object('username',other.username);
  elsif op='delete' then
    delete from public.worship_team_auth where id=target;
    delete from public.team_members where id=target;
    return '{}'::jsonb;
  end if;
  return denied;
exception when unique_violation then return '{"error":"duplicate"}';
when foreign_key_violation then return '{"error":"referenced"}';
end $$;
revoke all on function public.worship_accounts(jsonb) from public,anon,authenticated;
grant execute on function public.worship_accounts(jsonb) to service_role;
alter table public.worship_team_auth enable row level security;
alter table public.team_members enable row level security;
drop policy if exists "Allow all on worship_team_auth" on public.worship_team_auth;
drop policy if exists "Allow all on team_members" on public.team_members;
revoke all on public.worship_team_auth,public.team_members from public,anon,authenticated;
commit;
