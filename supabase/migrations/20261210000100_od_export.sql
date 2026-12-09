-- dax: OD (on-duty) attendance sheets
-- Faculty need a signed list of who attended an event, with each student's registration number, to grant duty leave.
-- A person's registration number is kept once, privately, and only flows out through od_sheet() to the organisers
-- of an event that person actually attended. Clubs that still ask "Registration number" (q_reg) as a join question
-- work too: od_sheet() falls back to that answer.

-- ---------------------------------------------------------------------------
-- Student details: your own row only
-- ---------------------------------------------------------------------------
create table public.student_ids (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  reg_no      text not null check (reg_no ~ '^[A-Za-z0-9/-]{4,20}$'),
  programme   text not null default '' check (char_length(programme) <= 60),   -- e.g. B.Tech ECE
  year        smallint check (year is null or year between 1 and 6),
  updated_at  timestamptz not null default now()
);
create trigger student_ids_touch before update on public.student_ids for each row execute function private.touch_updated_at();

grant select, insert, delete on public.student_ids to authenticated;
grant update (reg_no, programme, year) on public.student_ids to authenticated;
alter table public.student_ids enable row level security;
create policy "own student id" on public.student_ids for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- registration numbers are stored upper-case so sheets sort and match cleanly
create function private.student_ids_fill() returns trigger language plpgsql set search_path = '' as $$
begin
  new.reg_no := upper(btrim(new.reg_no));
  new.programme := btrim(new.programme);
  return new;
end $$;
create trigger student_ids_fill before insert or update on public.student_ids for each row execute function private.student_ids_fill();

-- ---------------------------------------------------------------------------
-- Per-event OD settings
--   od_from / od_to: the leave window faculty should grant (defaults to the event's own times when empty)
-- ---------------------------------------------------------------------------
alter table public.events
  add column od_from timestamptz,
  add column od_to   timestamptz,
  add constraint events_od_window check (od_from is null or od_to is null or od_to > od_from);
grant update (od_from, od_to) on public.events to authenticated;

-- every sheet that was pulled, so heads can see who exported whose details and when
create table public.od_exports (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  exported_by   uuid references public.profiles (id) on delete set null,
  row_count     integer not null,
  created_at    timestamptz not null default now()
);
create index od_exports_event_idx on public.od_exports (event_id, created_at desc);
grant select on public.od_exports to authenticated;
alter table public.od_exports enable row level security;
create policy "organisers see od exports" on public.od_exports for select to authenticated
  using (private.has_perm(community_id, 'manage_events'));

-- ---------------------------------------------------------------------------
-- od_sheet(event): everything an OD sheet needs, for organisers only
-- Returns { event: {...}, club: {...}, rows: [...], missing: n }
--   rows: attended people sorted by registration number; reg_no is '' when the person hasn't given one
-- ---------------------------------------------------------------------------
create function private.od_sheet_base(event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  e public.events;
  c public.communities;
  rows jsonb;
  n integer;
begin
  select * into e from public.events where id = event;
  if e.id is null or not private.has_perm(e.community_id, 'manage_events') then
    raise exception 'Only event organisers can download the OD sheet.';
  end if;
  select * into c from public.communities where id = e.community_id;

  select coalesce(jsonb_agg(r order by (r ->> 'reg_no') = '', r ->> 'reg_no', r ->> 'name'), '[]'), count(*)
  into rows, n
  from (
    select jsonb_build_object(
      'user_id', v.user_id,
      'name', p.name,
      'alias', coalesce(m.alias, p.nickname),
      'reg_no', coalesce(s.reg_no, upper(btrim(a.answers ->> 'q_reg')), ''),
      'programme', coalesce(nullif(s.programme, ''), a.answers ->> 'q_branch', ''),
      'year', coalesce(s.year::text, a.answers ->> 'q_year', ''),
      'checked_in_at', v.attended_at
    ) as r
    from public.event_rsvps v
    join public.profiles p on p.id = v.user_id
    left join public.memberships m on m.community_id = v.community_id and m.user_id = v.user_id
    left join public.student_ids s on s.user_id = v.user_id
    left join public.member_answers a on a.community_id = v.community_id and a.user_id = v.user_id
    where v.event_id = event and v.attended_at is not null
  ) x;

  insert into public.od_exports (event_id, community_id, exported_by, row_count) values (e.id, e.community_id, me, n);
  perform private.log(e.community_id, 'od_export', e.id::text, jsonb_build_object('rows', n));

  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', e.id, 'title', e.title, 'place', e.place, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
      'od_from', coalesce(e.od_from, e.starts_at), 'od_to', coalesce(e.od_to, e.ends_at, e.starts_at + interval '3 hours')),
    'club', jsonb_build_object(
      'name', c.name, 'institution', c.verify_institution, 'verified', c.verify_status = 'verified'),
    'rows', rows,
    'missing', (select count(*) from jsonb_array_elements(rows) j where j ->> 'reg_no' = ''),
    'generated_at', now()
  );
end $$;

create function public.od_sheet(event uuid) returns jsonb
language sql security definer set search_path = '' as $$ select private.od_sheet_base(event) $$;
revoke execute on function private.od_sheet_base(uuid) from public, anon;

-- attended people who haven't given a registration number get a nudge (organisers press "Remind")
create function public.od_remind_missing(event uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare e public.events; n integer := 0; who uuid;
begin
  perform private.require_user();
  select * into e from public.events where id = event;
  if e.id is null or not private.has_perm(e.community_id, 'manage_events') then
    raise exception 'Only event organisers can send reminders.';
  end if;
  for who in
    select v.user_id from public.event_rsvps v
    left join public.student_ids s on s.user_id = v.user_id
    left join public.member_answers a on a.community_id = v.community_id and a.user_id = v.user_id
    where v.event_id = event and v.attended_at is not null
      and s.reg_no is null and coalesce(btrim(a.answers ->> 'q_reg'), '') = ''
    limit 500
  loop
    perform private.notify(who, 'Add your registration number in Profile so you get OD for "' || e.title || '".',
                           e.community_id, jsonb_build_object('page', 'profile', 'section', 'student'), 'od');
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.od_sheet(uuid), public.od_remind_missing(uuid) from public, anon;
grant execute on function public.od_sheet(uuid), public.od_remind_missing(uuid) to authenticated;
revoke execute on function private.student_ids_fill() from public, anon;
