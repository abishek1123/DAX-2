-- Domain add-ons: off by default, code review flow, gallery privacy and featuring, setlists
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select gen_random_uuid(), k || '@vit.ac.in', now(), jsonb_build_object('name', initcap(k), 'nickname', k || '_ad', 'consent', true)
from unnest(array['head','dev','rev','out']) k;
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
insert into ids values ('club', public.create_community('{"name":"Addon Club","kind":"club","join_policy":"open","tags":[]}'::jsonb));
select pg_temp.as_('dev'); select public.join_community((select id from ids where k = 'club'), '', '{}'::jsonb);
select pg_temp.as_('rev'); select public.join_community((select id from ids where k = 'club'), '', '{}'::jsonb);

-- off by default
select pg_temp.expect_fail('dev', format('insert into public.code_reviews (community_id, title, url) values (%L, ''Line follower PID'', ''https://github.com/x/y/pull/1'')', (select id from ids where k = 'club')), '%row-level security%');
-- only people who edit the club switch add-ons on
select pg_temp.as_('dev');
update public.communities set addons = '{code_review,portfolio,setlists}' where id = (select id from ids where k = 'club');
do $$ begin assert (select cardinality(addons) from public.communities where id = (select id from ids where k = 'club')) = 0, 'member switched add-ons'; end $$;
select pg_temp.as_('head');
update public.communities set addons = '{code_review,portfolio,setlists}' where id = (select id from ids where k = 'club');

-- code review: submit, can't self-review, claim, ask for changes, approve, merge
select pg_temp.expect_fail('dev', format('insert into public.code_reviews (community_id, title, url) values (%L, ''Bad link'', ''javascript:alert(1)'')', (select id from ids where k = 'club')), '%check constraint%');
select pg_temp.as_('dev');
insert into public.code_reviews (community_id, title, url, language) values ((select id from ids where k = 'club'), 'Line follower PID', 'https://github.com/x/y/pull/1', 'C++')
returning id as review \gset
insert into ids values ('review', :'review');
select pg_temp.expect_fail('dev', format('select public.claim_review(%L)', (select id from ids where k = 'review')), 'Ask someone else to review your own code.');
select pg_temp.expect_fail('dev', format('select public.comment_review(%L, ''lgtm'', ''approve'')', (select id from ids where k = 'review')), 'You can''t approve your own code.');
select pg_temp.expect_fail('dev', format('update public.code_reviews set status = ''approved'' where id = %L', (select id from ids where k = 'review')), '%permission denied%');
select pg_temp.expect_fail('dev', format('select public.finish_review(%L, ''merged'')', (select id from ids where k = 'review')), 'Get an approval before marking it merged.');
select pg_temp.as_('rev'); select public.claim_review((select id from ids where k = 'review'));
select public.comment_review((select id from ids where k = 'review'), 'Integral windup on line 40', 'changes');
do $$ begin assert (select status from public.code_reviews where id = (select id from ids where k = 'review')) = 'changes', 'changes'; end $$;
select pg_temp.as_('dev'); select public.comment_review((select id from ids where k = 'review'), 'Clamped it, please look again');
do $$ begin assert (select status from public.code_reviews where id = (select id from ids where k = 'review')) = 'in_review', 'back in review'; end $$;
select pg_temp.as_('rev'); select public.comment_review((select id from ids where k = 'review'), 'Ship it', 'approve');
select pg_temp.as_('dev'); select public.finish_review((select id from ids where k = 'review'), 'merged');
do $$ begin assert (select count(*) from public.review_comments) = 3, 'comments'; end $$;
-- outsiders see nothing
select pg_temp.as_('out');
do $$ begin assert (select count(*) from public.code_reviews) = 0 and (select count(*) from public.review_comments) = 0, 'outsider sees reviews'; end $$;

-- gallery: members only, featured is public, likes counted, only heads feature
select pg_temp.as_('dev');
insert into public.portfolio_items (community_id, title, kind, link) values ((select id from ids where k = 'club'), 'Bot render', 'design', 'https://behance.net/x')
returning id as item \gset
insert into ids values ('item', :'item');
select pg_temp.expect_fail('dev', format('insert into public.portfolio_items (community_id, title, link, featured) values (%L, ''Sneaky'', ''https://x.y'', true)', (select id from ids where k = 'club')), '%row-level security%');
select pg_temp.expect_fail('dev', format('select public.feature_item(%L, true)', (select id from ids where k = 'item')), 'Only heads can feature work.');
select pg_temp.as_('rev'); insert into public.portfolio_likes (item_id) values ((select id from ids where k = 'item'));
select pg_temp.as_('out');
do $$ begin assert (select count(*) from public.portfolio_items) = 0, 'outsider sees unfeatured'; end $$;
select pg_temp.as_('head'); select public.feature_item((select id from ids where k = 'item'), true);
select pg_temp.as_('out');
do $$ begin assert (select like_count from public.portfolio_items) = 1, 'outsider sees featured with likes'; end $$;
select pg_temp.expect_fail('out', format('insert into public.portfolio_likes (item_id) values (%L)', (select id from ids where k = 'item')), '%row-level security%');

-- setlists: heads and event managers write, members read, reorder in one call
select pg_temp.as_('head');
insert into public.setlists (community_id, title) values ((select id from ids where k = 'club'), 'Riviera 2027') returning id as sl \gset
insert into ids values ('sl', :'sl');
insert into public.setlist_songs (setlist_id, community_id, position, title, artist, song_key, bpm, seconds)
values (:'sl', (select id from ids where k = 'club'), 0, 'Opener', 'Band', 'E', 120, 240),
       (:'sl', (select id from ids where k = 'club'), 1, 'Closer', 'Band', 'A', 90, 300);
select public.reorder_setlist((select id from ids where k = 'sl'), array(select id from public.setlist_songs order by position desc));
do $$ begin assert (select title from public.setlist_songs where position = 0) = 'Closer', 'reordered'; end $$;
select pg_temp.expect_fail('dev', format('insert into public.setlists (community_id, title) values (%L, ''Mine'')', (select id from ids where k = 'club')), '%row-level security%');
select pg_temp.as_('dev');
do $$ begin assert (select count(*) from public.setlist_songs) = 2, 'members read songs'; end $$;
select test_logout();
rollback;
