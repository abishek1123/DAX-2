-- Recruitment drives: form, privacy of results, interview slots, publishing, accepting an offer
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select gen_random_uuid(), k || '@vit.ac.in', now(), jsonb_build_object('name', initcap(k), 'nickname', k || '_rc', 'consent', true)
from unnest(array['head','mem','ann','bob','cat']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;

create function pg_temp.as_(who text) returns void language sql as $$ select test_logout(); select test_login((select id from ids where k = who)) $$;
create function pg_temp.expect_fail(who text, q text, msg text) returns void language plpgsql as $$
begin
  perform pg_temp.as_(who);
  begin
    execute q;
    raise exception 'expected failure: %', msg;
  exception when others then
    if sqlerrm not like msg then raise exception 'wrong error: % (wanted %)', sqlerrm, msg; end if;
  end;
end $$;

select pg_temp.as_('head');
insert into ids values ('club', public.create_community('{"name":"Recruit Club","kind":"club","join_policy":"approval","tags":[]}'::jsonb));
insert into public.domains (community_id, name) values ((select id from ids where k = 'club'), 'Firmware');
insert into public.recruit_drives (community_id, title, positions, max_choices, questions, closes_at)
values ((select id from ids where k = 'club'), 'Fresher drive 2027', '{Firmware,Design,Outreach}', 2,
        '[{"id":"why","label":"Why join?","kind":"long","required":true,"options":[]}]', now() + interval '7 days')
returning id as drive \gset
insert into ids values ('drive', :'drive');

-- drafts are invisible and closed to applicants
select pg_temp.as_('ann');
do $$ begin assert (select count(*) from public.recruit_drives) = 0, 'draft visible'; end $$;
select pg_temp.expect_fail('ann', format('select public.apply_to_drive(%L, ''{Firmware}'', ''{"why":"robots"}'')', (select id from ids where k = 'drive')), 'Drive not found.');
-- status only moves through set_drive_status
select pg_temp.expect_fail('head', format('update public.recruit_drives set status = ''open'' where id = %L', (select id from ids where k = 'drive')), '%permission denied%');
select pg_temp.as_('head');
select public.set_drive_status((select id from ids where k = 'drive'), 'open');

-- form rules
select pg_temp.expect_fail('ann', format('select public.apply_to_drive(%L, ''{Firmware}'', ''{}'')', (select id from ids where k = 'drive')), 'Please answer "Why join?".');
select pg_temp.expect_fail('ann', format('select public.apply_to_drive(%L, ''{Nope}'', ''{"why":"x"}'')', (select id from ids where k = 'drive')), 'Pick at least one position.');
select pg_temp.expect_fail('ann', format('select public.apply_to_drive(%L, ''{Firmware,Design,Outreach}'', ''{"why":"x"}'')', (select id from ids where k = 'drive')), 'Pick at most 2 positions.');
select pg_temp.as_('ann'); select public.apply_to_drive((select id from ids where k = 'drive'), '{Firmware,Design,Firmware}', '{"why":"robots"}');
select pg_temp.as_('bob'); select public.apply_to_drive((select id from ids where k = 'drive'), '{Design}', '{"why":"posters"}');
select pg_temp.as_('cat'); select public.apply_to_drive((select id from ids where k = 'drive'), '{Outreach}', '{"why":"events"}');
select pg_temp.as_('ann');
do $$ begin assert (select (public.my_applications() -> 0 -> 'positions')) = '["Firmware","Design"]'::jsonb, 'positions deduped'; end $$;

-- applicants and ordinary members can't see anyone's application
do $$ begin assert (select count(*) from public.recruit_applications) = 0, 'applicant sees applications'; end $$;
select pg_temp.as_('mem');
do $$ begin assert (select count(*) from public.recruit_applications) = 0, 'outsider sees applications'; end $$;
select pg_temp.expect_fail('ann', format('select public.drive_board(%L)', (select id from ids where k = 'drive')), 'Drive not found.');

-- head shortlists ann and bob, adds a slot; ann books
select pg_temp.as_('head');
select public.set_applicant_stage(array(select id from public.recruit_applications where user_id in (select id from ids where k in ('ann','bob'))), 'shortlisted');
select test_logout();
do $$ begin assert (select count(*) from public.notifications where kind = 'recruit') = 2, 'shortlist notifications'; end $$;
select pg_temp.as_('head');
insert into public.recruit_slots (drive_id, community_id, starts_at, place, capacity)
values ((select id from ids where k = 'drive'), (select id from ids where k = 'club'), now() + interval '2 days', 'TT 412', 1) returning id as slot \gset
insert into ids values ('slot', :'slot');
select pg_temp.expect_fail('cat', format('select public.book_slot(%L)', (select id from ids where k = 'slot')), 'Only shortlisted applicants can book an interview.');
select pg_temp.as_('cat');
do $$ begin assert jsonb_array_length(public.drive_slots((select id from ids where k = 'drive'))) = 0, 'unshortlisted sees slots'; end $$;
select pg_temp.as_('ann'); select public.book_slot((select id from ids where k = 'slot'));
select pg_temp.expect_fail('bob', format('select public.book_slot(%L)', (select id from ids where k = 'slot')), 'That slot just filled up. Pick another.');
-- booked slots can't be moved
select pg_temp.expect_fail('head', format('update public.recruit_slots set starts_at = now() + interval ''3 days'' where id = %L', (select id from ids where k = 'slot')), 'People already booked this slot.%');

-- scores: one per reviewer, applicants never see them
select pg_temp.as_('head');
insert into public.recruit_reviews (application_id, community_id, score, note)
select id, community_id, 4, 'solid' from public.recruit_applications where user_id = (select id from ids where k = 'ann');
do $$ begin assert (select (public.drive_board((select id from ids where k = 'drive')) -> 'applicants' -> 0 ->> 'score')::numeric) = 4, 'score'; end $$;

-- decisions stay hidden until published
select public.set_applicant_stage(array(select id from public.recruit_applications where user_id = (select id from ids where k = 'ann')), 'selected', 'Firmware');
select public.set_applicant_stage(array(select id from public.recruit_applications where user_id = (select id from ids where k = 'bob')), 'rejected');
select pg_temp.expect_fail('head', format('select public.publish_results(%L)', (select id from ids where k = 'drive')), 'Decide on everyone first%');
select public.set_applicant_stage(array(select id from public.recruit_applications where user_id = (select id from ids where k = 'cat')), 'waitlisted');
select pg_temp.as_('bob');
do $$ begin assert (public.my_applications() -> 0 ->> 'stage') = 'shortlisted', 'rejection leaked before results'; end $$;
select pg_temp.as_('cat');
do $$ begin assert (public.my_applications() -> 0 ->> 'stage') = 'applied', 'waitlist leaked before results'; end $$;
select pg_temp.expect_fail('ann', format('select public.accept_offer(%L)', (select id from ids where k = 'drive')), 'There is no offer to accept.');

select pg_temp.as_('head');
do $$ begin assert public.publish_results((select id from ids where k = 'drive'), 'Welcome aboard!') = 3, 'publish count'; end $$;
select pg_temp.as_('bob');
do $$ begin assert (public.my_applications() -> 0 ->> 'stage') = 'rejected', 'result after publish'; end $$;
select pg_temp.as_('ann');
do $$ begin assert (public.my_applications() -> 0 ->> 'offered') = 'Firmware', 'offer'; end $$;
select public.accept_offer((select id from ids where k = 'drive'));
do $$ begin
  assert (select cardinality(domain_ids) from public.memberships where user_id = (select id from ids where k = 'ann')) = 1, 'joined into domain';
end $$;
-- a waitlisted person can be promoted later
select pg_temp.as_('head');
select public.promote_waitlisted((select id from public.recruit_applications where user_id = (select id from ids where k = 'cat')), 'Outreach');
select pg_temp.as_('cat'); select public.accept_offer((select id from ids where k = 'drive'));
do $$ begin assert private.is_member((select id from ids where k = 'club')), 'promoted joins'; end $$;
-- non-recruiter members can't create drives or move stages
select pg_temp.expect_fail('cat', format('insert into public.recruit_drives (community_id, title, closes_at) values (%L, ''Sneaky'', now() + interval ''1 day'')', (select id from ids where k = 'club')), '%row-level security%');
select pg_temp.expect_fail('cat', format('select public.set_applicant_stage(array[(select id from public.recruit_applications where user_id = %L)], ''selected'')', (select id from ids where k = 'cat')), '%');
-- a drive with applicants can't be deleted
select pg_temp.as_('head');
delete from public.recruit_drives where id = (select id from ids where k = 'drive');
do $$ begin assert exists (select 1 from public.recruit_drives where id = (select id from ids where k = 'drive')), 'drive deleted'; end $$;
select test_logout();
rollback;
