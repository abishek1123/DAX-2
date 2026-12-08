-- OD sheets: only organisers, only attended people, registration numbers private otherwise
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, raw_user_meta_data)
select gen_random_uuid(), k || '@vitstudent.ac.in', jsonb_build_object('name', initcap(k) || ' Kumar', 'nickname', k || '_od', 'consent', true)
from unnest(array['head','mem','mem2','late','out']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;

select test_login((select id from ids where k = 'head'));
insert into ids values ('club', public.create_community('{"name":"Robo OD","kind":"club","join_policy":"open","tags":[]}'::jsonb));
select test_logout();

-- everyone but "out" joins; mem2 gives reg no only through the join answer
do $$ declare u text; begin
  foreach u in array array['mem','mem2','late'] loop
    perform test_login((select id from ids where k = u));
    perform public.join_community((select id from ids where k = 'club'), '', case when u = 'mem2' then '{"q_reg":" 22bce0042 ","q_branch":"CSE"}'::jsonb else '{}'::jsonb end);
    perform test_logout();
  end loop;
end $$;

select test_login((select id from ids where k = 'head'));
insert into public.events (id, community_id, title, starts_at, ends_at, place)
values (gen_random_uuid(), (select id from ids where k = 'club'), 'Hack night', now() - interval '1 hour', now() + interval '2 hours', 'SJT 101')
returning id \gset ev_
insert into ids values ('event', :'ev_id');
select test_logout();

-- mem saves their student id; they can read their own but nobody else's
select test_login((select id from ids where k = 'mem'));
insert into public.student_ids (user_id, reg_no, programme, year) values ((select id from ids where k = 'mem'), ' 22bec1234 ', 'B.Tech ECE', 3);
do $$ begin assert (select reg_no from public.student_ids) = '22BEC1234', 'stored upper-case'; end $$;
select test_logout();
select test_login((select id from ids where k = 'head'));
do $$ begin assert (select count(*) from public.student_ids) = 0, 'head cannot read others'' student ids'; end $$;
select test_logout();

-- mem and mem2 check in; late only RSVPs
do $$ declare u text; code text; begin
  select checkin_code into code from public.event_secrets where event_id = (select id from ids where k = 'event');
  foreach u in array array['mem','mem2'] loop
    perform test_login((select id from ids where k = u));
    perform public.check_in((select id from ids where k = 'event'), lower(code));
    perform test_logout();
  end loop;
  perform test_login((select id from ids where k = 'late'));
  insert into public.event_rsvps (event_id, user_id, community_id) values ((select id from ids where k = 'event'), (select id from ids where k = 'late'), (select id from ids where k = 'club'));
  perform test_logout();
end $$;

-- plain members and outsiders are refused
do $$ declare u text; begin
  foreach u in array array['mem','out'] loop
    perform test_login((select id from ids where k = u));
    begin
      perform public.od_sheet((select id from ids where k = 'event'));
      raise exception 'od_sheet should be refused for %', u;
    exception when others then
      if sqlerrm not like 'Only event organisers%' then raise; end if;
    end;
    perform test_logout();
  end loop;
end $$;

-- the head gets both attendees, sorted by reg no, with the join-answer fallback; "late" is left out
select test_login((select id from ids where k = 'head'));
do $$ declare s jsonb := public.od_sheet((select id from ids where k = 'event')); begin
  assert jsonb_array_length(s -> 'rows') = 2, 'two attendees, got ' || (s -> 'rows')::text;
  assert s #>> '{rows,0,reg_no}' = '22BCE0042' and s #>> '{rows,0,programme}' = 'CSE', 'fallback to join answers: ' || (s -> 'rows')::text;
  assert s #>> '{rows,1,reg_no}' = '22BEC1234' and s #>> '{rows,1,name}' = 'Mem Kumar' and s #>> '{rows,1,year}' = '3', 'student id used';
  assert (s ->> 'missing')::int = 0;
  assert s #>> '{event,place}' = 'SJT 101' and s #>> '{event,od_from}' is not null;
  assert (select count(*) from public.od_exports) = 1, 'export recorded';
end $$;
-- reminders go only to attendees with no reg no (none here)
do $$ begin assert public.od_remind_missing((select id from ids where k = 'event')) = 0; end $$;
select test_logout();

-- remove mem2's answer: now one is missing and gets reminded
update public.member_answers set answers = '{}' where user_id = (select id from ids where k = 'mem2');
select test_login((select id from ids where k = 'head'));
do $$ begin
  assert (public.od_sheet((select id from ids where k = 'event')) ->> 'missing')::int = 1;
  assert public.od_remind_missing((select id from ids where k = 'event')) = 1;
end $$;
select test_logout();
do $$ begin assert (select count(*) from public.notifications where kind = 'od' and user_id = (select id from ids where k = 'mem2')) = 1, 'mem2 reminded'; end $$;
rollback;
