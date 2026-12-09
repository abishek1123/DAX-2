-- dax: AI assistant (summarise chats, draft announcements, "what's due this week")
-- The ai edge function reads club data with the CALLER's own token, so it can only ever see what that person
-- can see (RLS). This file adds the guard rails: per-club on/off, per-person and per-club quotas, and a usage log.

alter table public.communities
  add column ai_enabled boolean not null default true,
  add column ai_monthly_limit integer not null default 300 check (ai_monthly_limit between 0 and 100000);
grant update (ai_enabled) on public.communities to authenticated;   -- the limit is set by the dax team only

create table public.ai_usage (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  community_id  uuid references public.communities (id) on delete cascade,   -- null for personal questions
  action        text not null check (action in ('summarize_chat', 'draft_announcement', 'ask')),
  status        text not null default 'running' check (status in ('running', 'done', 'failed')),
  model         text,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  created_at    timestamptz not null default now()
);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at desc);
create index ai_usage_club_idx on public.ai_usage (community_id, created_at desc);
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;
alter table public.ai_usage enable row level security;
create policy "own ai usage" on public.ai_usage for select to authenticated using (user_id = (select auth.uid()));
create policy "heads see club ai usage" on public.ai_usage for select to authenticated using (private.is_head(community_id));

-- ai_begin: checks you may use the assistant for this, reserves one request, returns its id.
--   10 a day per person (free AI tiers are small); the club's monthly limit for club actions; drafting needs post_announcements.
create function public.ai_begin(action text, cid uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); c public.communities; id uuid;
begin
  if action not in ('summarize_chat', 'draft_announcement', 'ask') then raise exception 'Unknown assistant action.'; end if;
  if action <> 'ask' and cid is null then raise exception 'Pick a club first.'; end if;
  if cid is not null then
    select * into c from public.communities where communities.id = cid;
    if c.id is null or not private.is_member(cid) then raise exception 'You are not in that club.'; end if;
    if not c.ai_enabled then raise exception 'The heads of % turned the assistant off.', c.name; end if;
    if action = 'draft_announcement' and not private.has_perm(cid, 'post_announcements') then
      raise exception 'Only people who can post announcements can draft them.';
    end if;
    if (select count(*) from public.ai_usage u where u.community_id = cid and u.created_at > date_trunc('month', now())) >= c.ai_monthly_limit then
      raise exception '% has used this month''s % assistant requests.', c.name, c.ai_monthly_limit;
    end if;
  end if;
  if (select count(*) from public.ai_usage u where u.user_id = me and u.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You''ve used the assistant 10 times today. Try again tomorrow.';
  end if;
  insert into public.ai_usage (user_id, community_id, action) values (me, cid, action) returning ai_usage.id into id;
  return id;
end $$;

-- ai_finish: the edge function (service role) records tokens and outcome
create function public.ai_finish(usage_id uuid, ok boolean, used_model text, tokens_in integer, tokens_out integer) returns void
language sql security definer set search_path = '' as $$
  update public.ai_usage set status = case when ok then 'done' else 'failed' end, model = used_model,
    input_tokens = greatest(tokens_in, 0), output_tokens = greatest(tokens_out, 0)
  where id = usage_id
$$;

-- what the assistant may know for "what's due": your own tasks and events, across your clubs (RLS still applies)
create function public.ai_my_week(days integer default 7) returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select private.require_user() id)
  select jsonb_build_object(
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'tasks', coalesce((select jsonb_agg(x order by x ->> 'due' nulls last) from (
      select jsonb_build_object('title', t.title, 'due', t.due, 'status', t.status, 'priority', t.priority, 'club', c.name) x
      from public.tasks t join public.task_assignees a on a.task_id = t.id join public.communities c on c.id = t.community_id, me
      where a.user_id = me.id and t.status <> 'done' and (t.due is null or t.due <= (now() at time zone 'Asia/Kolkata')::date + least(days, 31))
      order by t.due nulls last limit 60) q), '[]'),
    'events', coalesce((select jsonb_agg(x order by x ->> 'starts_at') from (
      select jsonb_build_object('title', e.title, 'starts_at', e.starts_at, 'place', e.place, 'club', c.name,
                                'going', exists (select 1 from public.event_rsvps r where r.event_id = e.id and r.user_id = me.id)) x
      from public.events e join public.memberships m on m.community_id = e.community_id join public.communities c on c.id = e.community_id, me
      where m.user_id = me.id and e.starts_at between now() and now() + make_interval(days => least(days, 31))
      order by e.starts_at limit 40) q), '[]')
  )
$$;

revoke execute on function public.ai_begin(text, uuid), public.ai_my_week(integer) from public, anon;
grant execute on function public.ai_begin(text, uuid), public.ai_my_week(integer) to authenticated;
revoke execute on function public.ai_finish(uuid, boolean, text, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_finish(uuid, boolean, text, integer, integer) to service_role;
