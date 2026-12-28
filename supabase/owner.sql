-- Project owner only. Verify the existing member ID privately before running.
-- select c.id,c.username,m.name from public.church_members_auth c join public.team_members m using(id) where lower(c.username)='johnmiko';
-- Replace the placeholder below. This also provides emergency owner recovery.
do $$
declare verified_id text := 'REPLACE_WITH_VERIFIED_EXISTING_MEMBER_ID';
        secret text := replace(gen_random_uuid()::text,'-','');
begin
 update worship_private.accounts set access='owner',cutoff=clock_timestamp(),
   digest=encode(sha256(convert_to(secret,'UTF8')),'hex'), expires=now()+interval '10 minutes',
   requested=null,attempts=0
 where id=verified_id and username='johnmiko' and not suspended;
 if not found then raise exception 'No matching existing profile. No changes made.'; end if;
 insert into worship_private.history values(default,'database owner','owner recovery','johnmiko');
 perform set_config('worship.one_time_code',secret,false);
end $$;
select current_setting('worship.one_time_code') as private_code;
