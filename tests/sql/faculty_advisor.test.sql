-- Faculty advisor: invite by email, read-only, event approval, OD gate
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select gen_random_uuid(), k || '@vit.ac.in', now(), jsonb_build_object('name', initcap(k), 'nickname', k || '_fa', 'consent', true)
from unnest(array['head','core','prof','other']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;
select test_login((select id from ids where k = 'head'));
insert into ids values ('club', public.create_community('{"name":"FA Club","kind":"club","join_policy":"open","tags":[]}'::jsonb));
select test_logout();
select test_login((select id from ids where k = 'core'));
select public.join_community((select id from ids where k = 'club'), '', '{}'::jsonb);
select test_logout();
select test_login((select id from ids where k = 'head'));
select public.set_member_role((select id from ids where k = 'club'), (select id from ids where k = 'core'), 'core');
select test_logout();

create function pg_temp.expect_fail(who text, q text, msg text) returns void language plpgsql as $$
begin
  perform test_login((select id from ids where k = who));
  begin
    execute q;
    raise exception 'expected failure: %', msg;
  exception when others then
    if sqlerrm not like msg then raise exception 'wrong error: % (wanted %)', sqlerrm, msg; end if;
  end;
  perform test_logout();
end $$;

-- only heads invite; core can't
select pg_temp.expect_fail('core', format('select public.invite_advisor(%L, %L)', (select id from ids where k = 'club'), 'prof@vit.ac.in'), 'Only heads can invite%');
select test_login((select id from ids where k = 'head'));
insert into ids values ('code', null);
update ids set id = null where k = 'code';
create temp table codes (c text); grant all on codes to authenticated;
insert into codes select public.invite_advisor((select id from ids where k = 'club'), ' Prof@VIT.ac.in ');
select test_logout();
-- the wrong account can't use it; nobody can make themselves advisor directly
select pg_temp.expect_fail('other', format('select public.accept_advisor_invite(%L)', (select c from codes)), 'This invite is for prof@vit.ac.in%');
select pg_temp.expect_fail('head', format('select public.set_member_role(%L, %L, %L)', (select id from ids where k = 'club'), (select id from ids where k = 'core'), 'advisor'), '%');
select test_login((select id from ids where k = 'prof'));
select public.accept_advisor_invite(lower((select c from codes)));
do $$ begin
  assert (select role_id from public.memberships where user_id = (select id from ids where k = 'prof')) = 'advisor';
end $$;
select test_logout();
select pg_temp.expect_fail('prof', format('select public.accept_advisor_invite(%L)', (select c from codes)), 'That advisor invite has expired%');

-- advisor is read-only
select pg_temp.expect_fail('prof', format('insert into public.posts (community_id, author_id, text) values (%L, %L, %L)',
  (select id from ids where k = 'club'), (select id from ids where k = 'prof'), 'hi'), 'Faculty advisors have a read-only view%');
-- head can't hand approval powers to core, or edit the advisor role
select pg_temp.expect_fail('head', format('update public.roles set perms = perms || %L::text[] where community_id = %L and id = %L',
  '{approve_events}', (select id from ids where k = 'club'), 'core'), 'Only the faculty advisor role can approve%');
select pg_temp.expect_fail('head', format('select public.delete_role(%L, %L)', (select id from ids where k = 'club'), 'advisor'), '%');

-- approval: off by default -> events are 'none'
select test_login((select id from ids where k = 'core'));
insert into public.events (id, community_id, title, starts_at, ends_at, place)
values (gen_random_uuid(), (select id from ids where k = 'club'), 'Open day', now() + interval '2 days', now() + interval '2 days 2 hours', 'SJT')
returning id \gset e1_
do $$ begin assert (select approval from public.events where title = 'Open day') = 'none'; end $$;
select test_logout();
-- head turns approval on
select test_login((select id from ids where k = 'head'));
update public.communities set require_event_approval = true where id = (select id from ids where k = 'club');
select test_logout();
select test_login((select id from ids where k = 'core'));
insert into public.events (id, community_id, title, starts_at, ends_at, place, approval)
values (gen_random_uuid(), (select id from ids where k = 'club'), 'Hackathon', now() - interval '1 hour', now() + interval '5 hours', 'TT', 'approved')
returning id \gset e2_
do $$ begin assert (select approval from public.events where title = 'Hackathon') = 'pending', 'organisers cannot self-approve'; end $$;
select test_logout();
select pg_temp.expect_fail('core', format('update public.events set approval = %L where id = %L', 'approved', :'e2_id'), 'permission denied%');
-- advisor was notified and sees it in the inbox
select test_login((select id from ids where k = 'prof'));
do $$ declare b jsonb := public.advisor_inbox(); begin
  assert jsonb_array_length(b -> 'events') = 1 and b #>> '{events,0,title}' = 'Hackathon', b::text;
  assert (select count(*) from public.notifications where kind = 'approval_request') = 1;
end $$;
select test_logout();

-- no check-in and no OD sheet while pending
create temp table code2 (c text); grant all on code2 to authenticated;
insert into code2 select checkin_code from public.event_secrets where event_id = :'e2_id';
select pg_temp.expect_fail('core', format('select public.check_in(%L, %L)', :'e2_id', (select c from code2)), 'Check-in opens once%');
select pg_temp.expect_fail('head', format('select public.od_sheet(%L)', :'e2_id'), 'The faculty advisor has to approve%');
-- rejecting needs a reason; core can't decide
select pg_temp.expect_fail('prof', format('select public.decide_event(%L, false, %L)', :'e2_id', ''), 'Say why%');
select pg_temp.expect_fail('core', format('select public.decide_event(%L, true)', :'e2_id'), 'Only the faculty advisor%');
select test_login((select id from ids where k = 'prof'));
select public.decide_event(:'e2_id', true, 'Book the hall');
select test_logout();
-- now check-in works and the OD sheet carries the approval
select test_login((select id from ids where k = 'core'));
select public.check_in(:'e2_id', (select c from code2));
do $$ begin assert (select count(*) from public.notifications where kind = 'accepted' and text like '"Hackathon" was approved%') = 1; end $$;
select test_logout();
select test_login((select id from ids where k = 'head'));
do $$ declare s jsonb := public.od_sheet((select id from public.events where title = 'Hackathon')); begin
  assert s #>> '{event,approved_by}' = 'Prof', s::text;
  assert jsonb_array_length(s -> 'rows') = 1;
end $$;
-- moving the event asks again
update public.events set place = 'Anna Auditorium' where title = 'Hackathon';
do $$ begin assert (select approval from public.events where title = 'Hackathon') = 'pending'; end $$;
-- head removes the advisor
select public.remove_advisor((select id from ids where k = 'club'), (select id from ids where k = 'prof'));
do $$ begin assert not exists (select 1 from public.memberships where role_id = 'advisor'); end $$;
select test_logout();
rollback;
