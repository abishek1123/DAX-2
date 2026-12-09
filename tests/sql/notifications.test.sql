-- Email delivery rules, deadline reminders and digests
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, raw_user_meta_data)
select gen_random_uuid(), k || '@vitstudent.ac.in', jsonb_build_object('name', initcap(k), 'nickname', k || '_nt', 'consent', true)
from unnest(array['head','mem','quiet']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;

select test_login((select id from ids where k = 'head'));
insert into ids values ('club', public.create_community('{"name":"Notify Club","kind":"club","join_policy":"approval","tags":[]}'::jsonb));
select test_logout();

-- quiet turns email off; prefs are private
select test_login((select id from ids where k = 'quiet'));
insert into public.notification_prefs (user_id, email_mode) values ((select id from ids where k = 'quiet'), 'off');
select test_logout();
select test_login((select id from ids where k = 'mem'));
do $$ begin assert (select count(*) from public.notification_prefs) = 0, 'cannot see others'' prefs'; end $$;
-- the outbox is invisible to clients
do $$ begin
  perform 1 from public.email_outbox;
  raise exception 'outbox should be refused';
exception when insufficient_privilege then null; end $$;
-- a join request notifies the head (approvals, instant by default) -> one email queued
select public.join_community((select id from ids where k = 'club'), 'hi', '{}'::jsonb);
select test_logout();
do $$ begin
  assert (select count(*) from public.email_outbox where user_id = (select id from ids where k = 'head') and kind = 'join_request') = 1, 'head emailed';
end $$;
-- quiet asks too: head gets the in-app notification but only one email per kind per 30 min
select test_login((select id from ids where k = 'quiet'));
select public.join_community((select id from ids where k = 'club'), 'hi', '{}'::jsonb);
select test_logout();
do $$ begin
  assert (select count(*) from public.notifications where user_id = (select id from ids where k = 'head') and kind = 'join_request') = 2;
  assert (select count(*) from public.email_outbox where user_id = (select id from ids where k = 'head')) = 1, 'throttled';
end $$;
-- approve both: mem gets an email, quiet (email off) does not
select test_login((select id from ids where k = 'head'));
select public.decide_request(j.id, true) from public.join_requests j where j.community_id = (select id from ids where k = 'club');
select test_logout();
do $$ begin
  assert (select count(*) from public.email_outbox where user_id = (select id from ids where k = 'mem') and kind = 'accepted') = 1, 'mem emailed';
  assert (select count(*) from public.email_outbox where user_id = (select id from ids where k = 'quiet')) = 0, 'quiet not emailed';
end $$;

-- deadline reminders: due tomorrow, assigned to mem; only once
insert into public.tasks (id, community_id, title, due, created_by)
values (gen_random_uuid(), (select id from ids where k = 'club'), 'Write report', (now() at time zone 'Asia/Kolkata')::date + 1, (select id from ids where k = 'head'))
returning id \gset t_
insert into public.task_assignees (task_id, user_id, community_id) values (:'t_id', (select id from ids where k = 'mem'), (select id from ids where k = 'club'));
do $$ begin
  assert private.queue_deadline_reminders() = 1, 'one reminder';
  assert private.queue_deadline_reminders() = 0, 'not twice';
  assert (select text from public.notifications where kind = 'deadline') = '"Write report" is due tomorrow';
  assert (select count(*) from public.email_outbox where kind = 'deadline') = 1, 'deadline emailed';
end $$;

-- weekly digest: head (heads a club) and mem (has a task) get one; quiet (email off) doesn't; not twice in a week
do $$ declare d jsonb; begin
  d := private.digest_for((select id from ids where k = 'head'));
  assert jsonb_array_length(d -> 'clubs') = 1 and (d #>> '{clubs,0,new_members}')::int = 3, 'head sees club summary: ' || d::text;
  assert private.queue_weekly_digests() = 2, 'two digests';
  assert private.queue_weekly_digests() = 0, 'once a week';
end $$;

-- claim + finish (service role)
set role service_role;
do $$ declare r record; n int := 0; begin
  for r in select * from public.claim_emails(100) loop
    n := n + 1;
    perform public.finish_email(r.id, r.kind <> 'digest', 'provider said no');
  end loop;
  assert n = 6, 'claimed ' || n;
  assert (select count(*) from public.email_outbox where status = 'sent') = 4;
  assert (select count(*) from public.email_outbox where status = 'queued' and attempts = 1) = 2, 'failed digests retried';
end $$;
reset role;
select test_login((select id from ids where k = 'mem'));
do $$ begin
  perform public.claim_emails(10);
  raise exception 'members must not claim emails';
exception when insufficient_privilege then null; end $$;
select test_logout();
rollback;
