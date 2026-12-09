-- dax: notification delivery (email + desktop) and the weekly digest
-- In-app notifications already exist (public.notifications, filled by triggers and RPCs). This adds:
--   notification_prefs  what each person wants by email / on the desktop
--   email_outbox        emails waiting to be sent; only the server (service role) reads it
--   deadline reminders  tasks due within 24 hours, once per task and person
--   weekly digest       one email per person: what's due, what needs them, and for heads what needs the club
-- Sending is done by the send-emails edge function (supabase/functions/send-emails), called every few minutes
-- by pg_cron. The provider (Brevo or Resend) is a secret on that function, so nothing here depends on it.

-- groups of notification kinds people can switch on or off for email
create function private.email_group(kind text) returns text language sql immutable set search_path = '' as $$
  select case
    when kind in ('join_request', 'accepted', 'declined', 'submission', 'changes', 'role', 'od', 'approval_request', 'advisor_joined') then 'approvals'
    when kind in ('mention', 'dm') then 'mentions'
    when kind in ('assigned', 'deadline') then 'deadlines'
    else null   -- comments, friend requests etc. stay in-app
  end
$$;

-- ---------------------------------------------------------------------------
-- Preferences (no row = defaults)
-- ---------------------------------------------------------------------------
create table public.notification_prefs (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  email_mode    text not null default 'instant' check (email_mode in ('instant', 'digest', 'off')),
  email_groups  text[] not null default '{approvals,mentions,deadlines}'
                check (email_groups <@ array['approvals', 'mentions', 'deadlines']),
  weekly_digest boolean not null default true,
  desktop       boolean not null default true,
  muted_communities uuid[] not null default '{}' check (cardinality(muted_communities) <= 200),
  updated_at    timestamptz not null default now()
);
create trigger notification_prefs_touch before update on public.notification_prefs for each row execute function private.touch_updated_at();
grant select, insert on public.notification_prefs to authenticated;
grant update (email_mode, email_groups, weekly_digest, desktop, muted_communities) on public.notification_prefs to authenticated;
alter table public.notification_prefs enable row level security;
create policy "own notification prefs" on public.notification_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function private.prefs_of(who uuid) returns public.notification_prefs
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p from public.notification_prefs p where p.user_id = who),
    row(who, 'instant', '{approvals,mentions,deadlines}'::text[], true, true, '{}'::uuid[], now())::public.notification_prefs)
$$;

-- ---------------------------------------------------------------------------
-- Outbox
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null,                       -- notification kind, or 'digest'
  subject       text not null check (char_length(subject) <= 200),
  payload       jsonb not null default '{}',          -- the function renders the email from this
  status        text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts      smallint not null default 0,
  error         text,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz
);
create index email_outbox_queue_idx on public.email_outbox (created_at) where status = 'queued';
create index email_outbox_user_day_idx on public.email_outbox (user_id, created_at desc);
alter table public.email_outbox enable row level security;   -- no policies: clients can't read or write it
grant all on public.email_outbox to service_role;

-- cap so one busy club can't flood an inbox or burn the free email quota
create function private.email_budget_ok(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.email_outbox o where o.user_id = who and o.created_at > now() - interval '1 day') < 8
$$;

-- every new notification: email it now if the person wants that kind instantly
create function private.notification_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.notification_prefs := private.prefs_of(new.user_id); g text := private.email_group(new.kind);
begin
  if g is null or p.email_mode <> 'instant' or not (g = any (p.email_groups)) then return null; end if;
  if new.community_id is not null and new.community_id = any (p.muted_communities) then return null; end if;
  -- one email per kind per 30 minutes per person: the rest show in the app and the digest
  if exists (select 1 from public.email_outbox o where o.user_id = new.user_id and o.kind = new.kind
             and o.created_at > now() - interval '30 minutes') then return null; end if;
  if not private.email_budget_ok(new.user_id) then return null; end if;
  insert into public.email_outbox (user_id, kind, subject, payload)
  values (new.user_id, new.kind, left(new.text, 200),
          jsonb_build_object('text', new.text, 'link', new.link, 'community',
                             (select c.name from public.communities c where c.id = new.community_id)));
  return null;
end $$;
create trigger notifications_email after insert on public.notifications
  for each row execute function private.notification_email();

-- ---------------------------------------------------------------------------
-- Deadline reminders: run hourly. Tasks due today or tomorrow that are not done, once per task and person.
-- ---------------------------------------------------------------------------
create table public.deadline_reminders (
  task_id   uuid not null references public.tasks (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  sent_at   timestamptz not null default now(),
  primary key (task_id, user_id)
);
alter table public.deadline_reminders enable row level security;
grant all on public.deadline_reminders to service_role;

create function private.queue_deadline_reminders(tz text default 'Asia/Kolkata') returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select t.id, t.title, t.due, t.community_id, a.user_id
    from public.tasks t join public.task_assignees a on a.task_id = t.id
    where t.status <> 'done' and t.due is not null
      and t.due between (now() at time zone tz)::date and (now() at time zone tz)::date + 1
      and not exists (select 1 from public.deadline_reminders r where r.task_id = t.id and r.user_id = a.user_id)
    limit 5000
  ), marked as (
    insert into public.deadline_reminders (task_id, user_id) select id, user_id from due returning task_id
  ), sent as (
    insert into public.notifications (user_id, kind, text, community_id, link)
    select user_id, 'deadline',
           format('"%s" is due %s', title, case when due = (now() at time zone tz)::date then 'today' else 'tomorrow' end),
           community_id, jsonb_build_object('communityId', community_id, 'view', 'c:tasks', 'taskId', id)
    from due returning 1
  )
  select count(*) into n from sent;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Weekly digest: run Monday morning. One email per person who has something worth reading.
-- ---------------------------------------------------------------------------
create function private.digest_for(who uuid, tz text default 'Asia/Kolkata') returns jsonb
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone tz)::date d),
  mine as (
    select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'due', t.due, 'club', c.name) order by t.due), '[]') j, count(*) n
    from public.tasks t join public.task_assignees a on a.task_id = t.id join public.communities c on c.id = t.community_id, today
    where a.user_id = who and t.status <> 'done' and t.due is not null and t.due <= today.d + 7
  ),
  events as (
    select coalesce(jsonb_agg(jsonb_build_object('title', e.title, 'at', e.starts_at, 'club', c.name, 'place', e.place) order by e.starts_at), '[]') j, count(*) n
    from public.events e join public.memberships m on m.community_id = e.community_id and m.user_id = who
    join public.communities c on c.id = e.community_id
    where e.starts_at between now() and now() + interval '7 days'
  ),
  unread as (
    select count(*) n from public.notifications x where x.user_id = who and x.read_at is null and x.created_at > now() - interval '14 days'
  ),
  headed as (   -- clubs where this person is head: what needs the club this week
    select coalesce(jsonb_agg(jsonb_build_object(
      'club', c.name,
      'requests', (select count(*) from public.join_requests j where j.community_id = c.id and j.status = 'pending'),
      'review', (select count(*) from public.tasks t where t.community_id = c.id and t.status = 'review'),
      'overdue', (select count(*) from public.tasks t, today where t.community_id = c.id and t.status <> 'done' and t.due < today.d),
      'new_members', (select count(*) from public.memberships m2 where m2.community_id = c.id and m2.joined_at > now() - interval '7 days'),
      'done_this_week', (select count(*) from public.tasks t where t.community_id = c.id and t.status = 'done' and t.updated_at > now() - interval '7 days')
    ) order by c.name), '[]') j, count(*) n
    from public.memberships m join public.roles r on r.community_id = m.community_id and r.id = m.role_id
    join public.communities c on c.id = m.community_id
    where m.user_id = who and r.rank = 0
  )
  select jsonb_build_object('tasks', mine.j, 'events', events.j, 'unread', unread.n, 'clubs', headed.j,
                            'worth_sending', mine.n + events.n + unread.n > 0 or headed.n > 0)
  from mine, events, unread, headed
$$;

create function private.queue_weekly_digests() returns integer
language plpgsql security definer set search_path = '' as $$
declare who uuid; d jsonb; n integer := 0;
begin
  for who in
    select p.id from public.profiles p
    left join public.notification_prefs np on np.user_id = p.id
    where coalesce(np.weekly_digest, true) and coalesce(np.email_mode, 'instant') <> 'off'
      and exists (select 1 from public.memberships m where m.user_id = p.id)
      and not exists (select 1 from public.email_outbox o where o.user_id = p.id and o.kind = 'digest' and o.created_at > now() - interval '6 days')
  loop
    d := private.digest_for(who);
    if (d ->> 'worth_sending')::boolean then
      insert into public.email_outbox (user_id, kind, subject, payload) values (who, 'digest', 'Your week on dax', d);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- people who chose "digest" instead of instant get their queued approvals/mentions summarised daily
create function private.queue_daily_summaries() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with pending as (
    select x.user_id, jsonb_agg(jsonb_build_object('text', x.text, 'link', x.link, 'at', x.created_at) order by x.created_at desc) items, count(*) c
    from public.notifications x
    join public.notification_prefs p on p.user_id = x.user_id and p.email_mode = 'digest'
    where x.read_at is null and x.created_at > now() - interval '1 day'
      and private.email_group(x.kind) = any (p.email_groups)
      and (x.community_id is null or not (x.community_id = any (p.muted_communities)))
    group by x.user_id
  ), ins as (
    insert into public.email_outbox (user_id, kind, subject, payload)
    select user_id, 'daily', format('%s new on dax', c), jsonb_build_object('items', items) from pending
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Used by the send-emails function (service role only): claim a batch, then report results
-- ---------------------------------------------------------------------------
create function public.claim_emails(batch integer default 50) returns table (id uuid, email text, name text, kind text, subject text, payload jsonb)
language sql security definer set search_path = '' as $$
  with picked as (
    select o.id from public.email_outbox o
    where o.status = 'queued' or (o.status = 'sending' and o.created_at < now() - interval '15 minutes' and o.attempts < 3)
    order by o.created_at limit least(batch, 200)
    for update skip locked
  )
  update public.email_outbox o set status = 'sending', attempts = o.attempts + 1
  from picked, auth.users u, public.profiles p
  where o.id = picked.id and u.id = o.user_id and p.id = o.user_id
  returning o.id, u.email, p.name, o.kind, o.subject, o.payload
$$;

create function public.finish_email(email_id uuid, ok boolean, err text default null) returns void
language sql security definer set search_path = '' as $$
  update public.email_outbox set
    status = case when ok then 'sent' when attempts >= 3 then 'failed' else 'queued' end,
    sent_at = case when ok then now() end,
    error = left(err, 500)
  where id = email_id
$$;

revoke execute on function public.claim_emails(integer), public.finish_email(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.claim_emails(integer), public.finish_email(uuid, boolean, text) to service_role;
revoke execute on function private.queue_deadline_reminders(text), private.queue_weekly_digests(), private.queue_daily_summaries(),
  private.digest_for(uuid, text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.queue_deadline_reminders(text), private.queue_weekly_digests(), private.queue_daily_summaries() to service_role;

-- a person's own digest preview (Settings shows "what next Monday's email would say")
create function public.my_digest_preview() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.digest_for(private.require_user())
$$;
revoke execute on function public.my_digest_preview() from public, anon;
grant execute on function public.my_digest_preview() to authenticated;
