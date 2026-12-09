-- Voice calls: only members can listen or talk on a room's topic, call log open/close
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select gen_random_uuid(), k || '@vit.ac.in', now(), jsonb_build_object('name', initcap(k), 'nickname', k || '_vc', 'consent', true)
from unnest(array['head','mem','out']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;
create function pg_temp.as_(who text) returns void language sql as $$ select test_logout(); select test_login((select id from ids where k = who)) $$;

select pg_temp.as_('head');
insert into ids values ('club', public.create_community('{"name":"Voice Club","kind":"club","join_policy":"open","tags":[]}'::jsonb));
insert into public.channels (community_id, name, kind) values ((select id from ids where k = 'club'), 'Lounge', 'voice');
select test_logout();
insert into ids select 'room', id from public.channels where community_id = (select id from ids where k = 'club') and kind = 'voice' limit 1;
insert into ids select 'text', id from public.channels where community_id = (select id from ids where k = 'club') and kind = 'text' limit 1;
do $$ begin assert (select id from ids where k = 'room') is not null, 'club has a voice room'; end $$;
select pg_temp.as_('mem'); select public.join_community((select id from ids where k = 'club'), '', '{}'::jsonb);

-- members may listen and send on the room's topic
select set_config('realtime.topic', 'call:' || (select id from ids where k = 'room'), true);
do $$ begin assert private.can_listen(realtime.topic()), 'member listens'; end $$;
insert into realtime.messages (topic, extension) values (realtime.topic(), 'broadcast');
insert into realtime.messages (topic, extension) values (realtime.topic(), 'presence');
-- not on a text channel's call topic, and not on community topics
select set_config('realtime.topic', 'call:' || (select id from ids where k = 'text'), true);
do $$ begin assert not private.can_listen(realtime.topic()), 'text channel is not a call'; end $$;
do $$ begin
  insert into realtime.messages (topic, extension) values (realtime.topic(), 'broadcast');
  raise exception 'sent on a text channel';
exception when insufficient_privilege then null; end $$;
select set_config('realtime.topic', 'community:' || (select id from ids where k = 'club'), true);
do $$ begin
  insert into realtime.messages (topic, extension) values (realtime.topic(), 'broadcast');
  raise exception 'sent on a community topic';
exception when insufficient_privilege then null; end $$;

-- outsiders can't listen or send
select pg_temp.as_('out');
select set_config('realtime.topic', 'call:' || (select id from ids where k = 'room'), true);
do $$ begin assert not private.can_listen(realtime.topic()), 'outsider listens'; end $$;
do $$ begin
  insert into realtime.messages (topic, extension) values (realtime.topic(), 'presence');
  raise exception 'outsider sent';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.call_joined((select id from ids where k = 'room'));
  raise exception 'outsider joined';
exception when raise_exception then if sqlerrm <> 'Room not found.' then raise; end if; end $$;

-- call log: joining twice closes the first row; leaving closes it
select pg_temp.as_('mem');
create temp table e (id uuid); grant all on e to authenticated;
insert into e select public.call_joined((select id from ids where k = 'room'));
insert into e select public.call_joined((select id from ids where k = 'room'));
do $$ begin assert (select count(*) from public.call_log where left_at is null) = 1, 'one open row'; end $$;
select public.call_left((select id from e order by id limit 1 offset 0));
select public.call_left((select id from e order by id limit 1 offset 1));
do $$ begin assert (select count(*) from public.call_log where left_at is null) = 0, 'all closed'; end $$;
select pg_temp.as_('out');
do $$ begin assert (select count(*) from public.call_log) = 0, 'outsider sees log'; end $$;
select test_logout();
rollback;
