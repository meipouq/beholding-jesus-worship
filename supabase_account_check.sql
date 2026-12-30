-- Read-only. No member emails, password hashes or keys are included in the result.
select
  count(*) as worship_logins,
  count(*) filter (where m.id is null) as missing_profiles,
  count(*) - count(distinct lower(a.username)) as duplicate_usernames,
  count(*) filter (where a.password_hash is null or a.salt is null or
    a.password_hash !~ '^(scrypt-v1:)?[0-9a-f]{64}$' or a.password_hash ~ '^0{56}') as passwords_to_review,
  coalesce(string_agg('@'||a.username, ', ' order by a.username)
    filter (where a.role in ('super_admin','worship_super_admin')), 'none') as super_admins,
  coalesce(string_agg('@'||a.username, ', ' order by a.username)
    filter (where a.role in ('admin','worship_admin')), 'none') as admins,
  count(*) filter (where lower(a.username)='quopiem' and
    coalesce(a.role,'') not in ('super_admin','worship_super_admin')) as legacy_owner_to_review
from public.worship_team_auth a
left join public.team_members m on m.id=a.id;
