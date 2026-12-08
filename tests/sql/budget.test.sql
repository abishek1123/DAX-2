-- Budget tracker: who sees money, claims, advisor approval, totals
\set ON_ERROR_STOP 1
begin;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select gen_random_uuid(), k || '@vit.ac.in', now(), jsonb_build_object('name', initcap(k), 'nickname', k || '_bt', 'consent', true)
from unnest(array['head','mem','prof','out']) k;
insert into ids select split_part(email, '@', 1), id from auth.users;
select test_login((select id from ids where k = 'head'));
insert into ids values ('club', public.create_community('{"name":"Budget Club","kind":"club","join_policy":"open","tags":[]}'::jsonb));
create temp table codes (c text); grant all on codes to authenticated;
insert into codes select public.invite_advisor((select id from ids where k = 'club'), 'prof@vit.ac.in');
select test_logout();
select test_login((select id from ids where k = 'mem'));
select public.join_community((select id from ids where k = 'club'), '', '{}'::jsonb);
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

-- head makes a budget with a sponsor and an expense
select test_login((select id from ids where k = 'head'));
insert into public.budgets (id, community_id, title, planned) values (gen_random_uuid(), (select id from ids where k = 'club'), 'Hackathon', 20000)
returning id \gset b_
insert into public.budget_lines (budget_id, community_id, kind, category, description, party, amount)
values (:'b_id', (select id from ids where k = 'club'), 'sponsor', 'Sponsor', 'Title sponsor', 'Acme', 15000),
       (:'b_id', (select id from ids where k = 'club'), 'expense', 'Food', 'Pizza', 'Dominos', 6000);
select test_logout();

-- members can't see budgets or amounts, only titles to file claims; outsiders see nothing
select test_login((select id from ids where k = 'mem'));
do $$ begin
  assert (select count(*) from public.budgets) = 0, 'member sees no budgets';
  assert (select count(*) from public.budget_lines) = 0, 'member sees no lines';
  assert public.budget_summary((select id from ids where k = 'club')) is null;
  assert (select count(*) from public.budget_titles((select id from ids where k = 'club'))) = 1;
end $$;
-- a member files a claim (paid out of pocket) and sees only it
insert into public.budget_lines (id, budget_id, community_id, kind, category, description, amount, paid_by, claim_status)
values (gen_random_uuid(), :'b_id', (select id from ids where k = 'club'), 'expense', 'Travel', 'Auto to venue', 250, (select id from ids where k = 'mem'), 'claimed')
returning id \gset claim_
do $$ begin assert (select count(*) from public.budget_lines) = 1, 'member sees own claim'; end $$;
select test_logout();
select pg_temp.expect_fail('mem', format('update public.budget_lines set claim_status = %L where id = %L', 'reimbursed', :'claim_id'), '%');
select pg_temp.expect_fail('mem', format('insert into public.budget_lines (budget_id, community_id, kind, description, amount) values (%L, %L, %L, %L, 1)',
  :'b_id', (select id from ids where k = 'club'), 'sponsor', 'fake'), '%row-level security%');
select pg_temp.expect_fail('out', format('select public.budget_titles(%L)', (select id from ids where k = 'club')), '%');

-- head can't self-approve status; submitting with no advisor auto-approves, with advisor goes to them
select pg_temp.expect_fail('head', format('update public.budgets set status = %L where id = %L', 'approved', :'b_id'), '%');
select test_login((select id from ids where k = 'prof'));
select public.accept_advisor_invite((select c from codes));
select test_logout();
select test_login((select id from ids where k = 'head'));
select public.submit_budget(:'b_id');
do $$ begin assert (select status from public.budgets where title = 'Hackathon') = 'submitted'; end $$;
select test_logout();
-- the advisor sees it (and its lines) in the inbox, and can read budgets; rejection needs a reason
select test_login((select id from ids where k = 'prof'));
do $$ declare b jsonb := public.advisor_inbox(); begin
  assert jsonb_array_length(b -> 'budgets') = 1 and jsonb_array_length(b #> '{budgets,0,lines}') = 3, b::text;
  assert (select count(*) from public.budgets) = 1;
end $$;
select test_logout();
select pg_temp.expect_fail('prof', format('select public.decide_budget(%L, false)', :'b_id'), 'Say why%');
select pg_temp.expect_fail('head', format('select public.decide_budget(%L, true)', :'b_id'), 'Only the faculty advisor%');
select test_login((select id from ids where k = 'prof'));
select public.decide_budget(:'b_id', true, 'ok');
select test_logout();

-- claims: approve, then reimburse; can't close with open claims
select test_login((select id from ids where k = 'head'));
select public.review_claim(:'claim_id', 'approve');
do $$ declare s jsonb := public.budget_summary((select id from ids where k = 'club')); begin
  assert (s #>> '{budgets,0,spent}')::numeric = 6250, s::text;
  assert (s #>> '{budgets,0,sponsors}')::numeric = 15000;
  assert (s #>> '{budgets,0,balance}')::numeric = 8750;
  assert (s #>> '{budgets,0,owed}')::numeric = 250;
  assert (s #>> '{budgets,0,over}')::boolean = false;
end $$;
select test_logout();
select pg_temp.expect_fail('head', format('select public.close_budget(%L)', :'b_id'), 'Settle the open expense claims first.');
select test_login((select id from ids where k = 'head'));
select public.review_claim(:'claim_id', 'reimbursed');
select public.close_budget(:'b_id');
select test_logout();
do $$ begin
  assert (select count(*) from public.notifications where user_id = (select id from ids where k = 'mem') and text like 'Your claim%') = 2;
end $$;
select pg_temp.expect_fail('head', format('insert into public.budget_lines (budget_id, community_id, kind, description, amount) values (%L, %L, %L, %L, 1)',
  :'b_id', (select id from ids where k = 'club'), 'expense', 'late', 'This budget is closed.'), 'This budget is closed.');
rollback;
