-- AI assistant guard rails
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, raw_user_meta_data)
select gen_random_uuid(), k || '@vitstudent.ac.in', jsonb_build_object('name', initcap(k), 'nickname', k || '_ai', 'consent', true)
from unnest(array['head','mem','out']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;
select test_login((select id from ids where k = 'head'));
insert into ids values ('club', public.create_community('{"name":"AI Club","kind":"club","join_policy":"open","tags":[]}'::jsonb));
select test_logout();
select test_login((select id from ids where k = 'mem'));
select public.join_community((select id from ids where k = 'club'), '', '{}'::jsonb);
select test_logout();

create function pg_temp.fails(who text, act text, club text, msg text) returns void language plpgsql as $$
begin
  perform test_login((select id from ids where k = who));
  begin
    perform public.ai_begin(act, (select id from ids where k = club));
    raise exception 'expected failure: %', msg;
  exception when others then
    if sqlerrm not like msg then raise exception 'wrong error: % (wanted %)', sqlerrm, msg; end if;
  end;
  perform test_logout();
end $$;

-- outsiders can't use a club's assistant; members can't draft announcements
select pg_temp.fails('out', 'summarize_chat', 'club', 'You are not in that club.');
select pg_temp.fails('mem', 'draft_announcement', 'club', 'Only people who can post announcements%');
select test_login((select id from ids where k = 'mem'));
do $$ begin
  assert public.ai_begin('summarize_chat', (select id from ids where k = 'club')) is not null;
  assert public.ai_begin('ask') is not null, 'personal question needs no club';
  assert (select count(*) from public.ai_usage) = 2, 'member sees own usage';
end $$;
select test_logout();
select test_login((select id from ids where k = 'head'));
do $$ begin
  assert public.ai_begin('draft_announcement', (select id from ids where k = 'club')) is not null;
  assert (select count(*) from public.ai_usage) = 2, 'head sees club usage, not members'' personal questions';
end $$;
-- the head turns it off
update public.communities set ai_enabled = false where id = (select id from ids where k = 'club');
select test_logout();
select pg_temp.fails('mem', 'summarize_chat', 'club', 'The heads of % turned the assistant off.');

-- monthly club limit
update public.communities set ai_enabled = true, ai_monthly_limit = 3 where id = (select id from ids where k = 'club');
select pg_temp.fails('mem', 'summarize_chat', 'club', '% has used this month''s 3 assistant requests.');
-- daily personal limit
update public.communities set ai_monthly_limit = 1000 where id = (select id from ids where k = 'club');
insert into public.ai_usage (user_id, action) select (select id from ids where k = 'mem'), 'ask' from generate_series(1, 8);
select pg_temp.fails('mem', 'ask', 'club', 'You''ve used the assistant 10 times today.%');

-- members can't record usage themselves
select test_login((select id from ids where k = 'mem'));
do $$ begin
  perform public.ai_finish(gen_random_uuid(), true, 'x', 1, 1);
  raise exception 'ai_finish should be refused';
exception when insufficient_privilege then null; end $$;
-- what's due: my own tasks only
do $$ declare w jsonb := public.ai_my_week(7); begin
  assert jsonb_typeof(w -> 'tasks') = 'array' and jsonb_typeof(w -> 'events') = 'array';
end $$;
select test_logout();
rollback;
