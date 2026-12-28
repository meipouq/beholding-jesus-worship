-- One-time upgrade. Back up first. Run in SQL Editor, then run owner.sql.
begin;
do $$ begin
 if (select count(*) from public.church_members_auth where lower(trim(username))='johnmiko')<>1
   or exists(select from public.church_members_auth c left join public.team_members m using(id)
     where m.id is null or lower(trim(c.username)) !~ '^[a-z0-9_.]{3,25}$') then
   raise exception 'Check the existing johnmiko profile, usernames and linked team members before upgrading.';
 end if;
end $$;
create schema worship_private;
revoke all on schema worship_private from public, anon, authenticated;
create table worship_private.accounts (
  id text primary key references public.team_members(id),
  username text unique not null,
  uid uuid unique references auth.users(id),
  access text not null default 'member' check(access in ('member','admin','owner')),
  suspended boolean not null default false,
  cutoff timestamptz not null default now(),
  requested timestamptz, digest text, expires timestamptz, attempts int not null default 0
);
create unique index one_owner on worship_private.accounts(access) where access='owner';
create table worship_private.history (
  at timestamptz default clock_timestamp(), actor text not null, action text not null, target text not null
);
create table worship_private.throttle (bucket text primary key, until_at timestamptz, hits int);
create table worship_private.settings (singleton boolean primary key check(singleton), registration boolean not null);
insert into worship_private.settings values(true,false);

-- Stop if accounts cannot be mapped unambiguously. Never create a duplicate profile.
insert into worship_private.accounts(id,username)
select id,lower(trim(username)) from public.church_members_auth;
-- Retire legacy verifiers. Old credentials must never re-enable sign-in.
update public.church_members_auth set salt='retired',password_hash='retired';
revoke all on public.church_members_auth from public,anon,authenticated;
drop policy if exists "Allow all on church_members_auth" on public.church_members_auth;
do $$ begin
 if exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename='church_members_auth' and schemaname='public') then
   alter publication supabase_realtime drop table public.church_members_auth;
 end if;
end $$;

-- The same session test protects PostgREST and server actions. Refreshed JWTs retain session_id.
create function worship_private.actor(u uuid,s uuid) returns setof worship_private.accounts
language sql stable security definer set search_path='' as $$
 select a.* from worship_private.accounts a join auth.sessions x on x.user_id=a.uid
 where a.uid=u and x.id=s and x.created_at>a.cutoff and not a.suspended
$$;
create function public.worship_access() returns text
language sql stable security definer set search_path='' as $$
 select access from worship_private.actor(auth.uid(),(auth.jwt()->>'session_id')::uuid)
$$;
revoke all on function public.worship_access() from public,anon;
grant execute on function public.worship_access() to authenticated;

do $$ declare t text; p record; begin
 foreach t in array array['team_members','songs','song_categories','vocalist_song_keys','service_lineups','rehearsals','tasks','announcements','conversations','messages','notifications'] loop
  execute format('alter table public.%I enable row level security',t);
  for p in select policyname from pg_policies where schemaname='public' and tablename=t loop
   execute format('drop policy %I on public.%I',p.policyname,t);
  end loop;
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy team_read on public.%I for select to authenticated using ((select public.worship_access()) is not null)',t);
  if t in ('service_lineups','announcements') then
    execute format('create policy protect_drafts on public.%I as restrictive for select to authenticated using (status is distinct from ''draft'' or (select public.worship_access()) in (''owner'',''admin''))',t);
  end if;
  if t <> 'team_members' then
    execute format('create policy team_manage on public.%I for all to authenticated using ((select public.worship_access()) in (''admin'',''owner''))',t);
  end if;
 end loop;
end $$;
create function public.worship_member_id() returns text language sql stable security definer set search_path='' as $$
 select id from worship_private.actor(auth.uid(),(auth.jwt()->>'session_id')::uuid)
$$;
revoke all on function public.worship_member_id() from public,anon;
grant execute on function public.worship_member_id() to authenticated;
do $$ declare t text; p record; begin
 foreach t in array array['push_subscriptions','push_preferences'] loop
   if to_regclass('public.'||t) is null then continue; end if;
   execute format('alter table public.%I enable row level security',t);
   for p in select policyname from pg_policies where schemaname='public' and tablename=t loop
     execute format('drop policy %I on public.%I',p.policyname,t);
   end loop;
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant select,insert,update,delete on public.%I to authenticated',t);
   execute format('create policy own_device on public.%I to authenticated using(user_id=(select public.worship_member_id()))',t);
 end loop;
end $$;

-- Account management is separate from editing directory entries.
create function public.directory_editable(member_id text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.worship_access()='owner' or (public.worship_access()='admin' and not exists(
 select from worship_private.accounts where id=member_id and access<>'member'))
$$;
create policy directory_add on public.team_members for insert to authenticated with check(public.directory_editable(id));
create policy directory_edit on public.team_members for update to authenticated using(public.directory_editable(id)) with check(public.directory_editable(id));
create policy directory_remove on public.team_members for delete to authenticated using(public.worship_access()='owner');
create function public.set_my_availability(value text) returns void language plpgsql security definer set search_path='' as $$
begin
 if value not in ('Available','Rehearsal Only','Traveling','On Break') then raise exception 'Invalid availability'; end if;
 update public.team_members set availability=value where id=(select id from worship_private.actor(auth.uid(),(auth.jwt()->>'session_id')::uuid));
 if not found then raise exception 'Not authorized'; end if;
end $$;
revoke all on function public.set_my_availability(text),public.directory_editable(text) from public,anon;
grant execute on function public.set_my_availability(text),public.directory_editable(text) to authenticated;

create function public.my_rsvp(event_id text,answer text) returns void language plpgsql security definer set search_path='' as $$
declare a worship_private.accounts; member_name text;
begin
 select * into a from worship_private.actor(auth.uid(),(auth.jwt()->>'session_id')::uuid);
 if a.id is null or answer not in ('going','maybe','cant_go') then raise exception 'Invalid response'; end if;
 select name into member_name from public.team_members where id=a.id;
 update public.rehearsals set participants=coalesce((select jsonb_agg(p) from jsonb_array_elements(participants) p where p->>'member_id' is distinct from a.id),'[]'::jsonb)
   || jsonb_build_array(jsonb_build_object('member_id',a.id,'member_name',member_name,'rsvp',answer)) where id=event_id;
end $$;
revoke all on function public.my_rsvp(text,text) from public,anon;
grant execute on function public.my_rsvp(text,text) to authenticated;

-- Only the backend can call this routine. Never accept actor IDs or digests directly from a browser.
create function public.worship_command(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 a worship_private.accounts; b worship_private.accounts;
 n text:=args->>'username'; k text:=args->>'id'; enabled boolean; hits_now int;
begin
 if op='settings' then return (select to_jsonb(registration) from worship_private.settings); end if;
 if op='limit' then
   delete from worship_private.throttle where until_at<now();
   insert into worship_private.throttle as r values(args->>'bucket',now()+interval '10 minutes',1)
   on conflict(bucket) do update set hits=r.hits+1 returning hits into hits_now;
   return to_jsonb(hits_now);
 end if;
 select registration into enabled from worship_private.settings;
 if op='register' then
   if not enabled or n !~ '^[a-z0-9_.]{3,25}$' or n='johnmiko' then raise exception 'Registration closed'; end if;
   insert into public.team_members(id,name,email,avatar,role_title,vocal_range,instrument)
     values(k,args->>'name',n||'@beholdingjesus.org',args->>'avatar',args->>'ministry',args->>'range',args->>'instrument');
   insert into worship_private.accounts(id,username,uid) values(k,n,(args->>'uid')::uuid);
   insert into worship_private.history values(default,n,'register',n);
   return '{}'::jsonb;
 end if;
 if op in ('lookup','request','redeem','bind') then
   select * into b from worship_private.accounts where username=n for update;
   if op='lookup' then return jsonb_build_object('uid',b.uid,'taken',b.id is not null,'registration',enabled,'suspended',b.suspended); end if;
   if b.id is null or b.suspended then return '{}'::jsonb; end if;
   if op='request' then
     if b.access<>'owner' and (b.expires is null or b.expires<now()) and (b.requested is null or b.requested<now()-interval '1 day') then
       update worship_private.accounts set requested=now(),digest=null where id=b.id;
       insert into worship_private.history values(default,n,op,n);
     end if;
     return '{}'::jsonb;
   end if;
   if op='bind' then
     if b.cutoff is distinct from (args->>'stamp')::timestamptz or b.uid is not null then raise exception 'Stale account'; end if;
     update worship_private.accounts set uid=(args->>'uid')::uuid where id=b.id;
     return '{}'::jsonb;
   end if;
   if b.expires>now() and b.attempts<5 and b.digest is not null then
     if b.digest=args->>'digest' or (b.access='owner' and b.digest=args->>'ownerDigest') then
       update worship_private.accounts set cutoff=clock_timestamp(),digest=null,expires=null,requested=null where id=b.id returning * into b;
       insert into worship_private.history values(default,n,'redeem',n);
       return jsonb_build_object('id',b.id,'uid',b.uid,'stamp',b.cutoff);
     end if;
     update worship_private.accounts set attempts=attempts+1, expires=case when attempts>=4 then now() else expires end where id=b.id;
   end if;
   return '{}'::jsonb;
 end if;

 select * into a from worship_private.actor((args->>'actor')::uuid,(args->>'session')::uuid);
 if a.id is null then return '{"invalid":true}'::jsonb; end if;
 if op='me' then
   return jsonb_build_object('access',a.access,'username',a.username,'profile',(select to_jsonb(m) from public.team_members m where id=a.id),
    'pending',(select count(*) from worship_private.accounts where requested is not null and (a.access='owner' or (a.access='admin' and access='member'))),
    'alert',case when a.access='owner' then (select jsonb_build_object('at',at,'target',target,'actor',actor,'action',action) from worship_private.history where action in ('suspend','restore','promote','demote','delete') order by at desc limit 1) end,
    'notice',(select action from worship_private.history where target=a.username and action in ('promote','demote','restore') order by at desc limit 1));
 end if;
 if op='password' then
   update worship_private.accounts set cutoff=clock_timestamp(),requested=null,digest=null,expires=null where id=a.id;
   insert into worship_private.history values(default,a.username,'password',a.username);
   return '{}'::jsonb;
 end if;
 if a.access not in ('admin','owner') then raise exception 'Denied'; end if;
 if op='list' then
   return jsonb_build_object('registration',enabled,'members',(select jsonb_agg(jsonb_build_object(
    'id',c.id,'name',m.name,'username',c.username,'ministry',m.role_title,'access',c.access,'suspended',c.suspended,'active',c.uid is not null,
    'requested',case when a.access='owner' or c.access='member' then c.requested end) order by m.name)
     from worship_private.accounts c join public.team_members m on m.id=c.id),
    'history',case when a.access='owner' then (select jsonb_agg(h) from (select * from worship_private.history order by at desc limit 100) h) else '[]'::jsonb end);
 end if;
 if op in ('open','close') and a.access='owner' then
   update worship_private.settings set registration=(op='open');
   insert into worship_private.history values(default,a.username,op,'registration');
   return '{}'::jsonb;
 end if;
 select * into b from worship_private.accounts where id=k for update;
 if b.id is null or b.id=a.id or b.access='owner' or (b.access='admin' and a.access<>'owner') then raise exception 'Protected account'; end if;
 if op in ('approve','reject') and b.username=n and b.requested is not null and not b.suspended and args->>'requestId'=to_jsonb(b.requested)#>>'{}' then
   update worship_private.accounts set requested=null, attempts=0,
    digest=case when op='approve' then args->>'digest' end,
    expires=case when op='approve' then now()+interval '10 minutes' end where id=k;
 elsif op in ('promote','demote') and a.access='owner' and not b.suspended and b.uid is not null
    and ((op='promote' and b.access='member') or (op='demote' and b.access='admin')) then
   update worship_private.accounts set access=case when op='promote' then 'admin' else 'member' end,
     requested=null,digest=null,expires=null,cutoff=clock_timestamp() where id=k;
 elsif op in ('suspend','restore') and b.suspended=(op='restore') then
   if op='suspend' and to_regclass('public.push_subscriptions') is not null then delete from public.push_subscriptions where user_id=k; end if;
   update worship_private.accounts set suspended=(op='suspend'),cutoff=clock_timestamp(),requested=null,digest=null,expires=null where id=k;
 elsif op='delete' and a.access='owner' and b.suspended and b.access='member' then
   delete from worship_private.accounts where id=k;
   delete from public.church_members_auth where id=k;
   update public.messages set sender_id=null where sender_id=k;
   delete from public.team_members where id=k;
   if to_regclass('public.push_subscriptions') is not null then delete from public.push_subscriptions where user_id=k; end if;
   if to_regclass('public.push_preferences') is not null then delete from public.push_preferences where user_id=k; end if;
   delete from auth.users where id=b.uid;
 else raise exception 'Action not permitted'; end if;
 insert into worship_private.history values(default,a.username,op,b.username);
 return '{}'::jsonb;
end $$;
revoke all on function public.worship_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.worship_command(text,jsonb) to service_role;
revoke all on all functions in schema worship_private from public,anon,authenticated;
commit;
