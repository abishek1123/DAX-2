-- dax: recruitment drives
-- A club opens a drive with its own application form and positions (usually its domains), shortlists applicants,
-- runs interview slots that shortlisted people book themselves, scores them, and publishes results.
-- Selected applicants accept the offer and become members in one step.
-- Who sees what:
--   heads and people with manage_recruitment: every application, score and note in their club
--   applicants: only their own application, through my_applications(); the final result only after it is published
--   everyone who can see the club: open drives (title, form, dates), never who applied

alter table public.roles drop constraint roles_perms_check;
alter table public.roles add constraint roles_perms_check check (perms <@ array[
  'assign_tasks', 'manage_tasks', 'remove_members', 'approve_members', 'manage_roles', 'post_announcements',
  'pin_posts', 'moderate_chat', 'manage_channels', 'manage_docs', 'manage_events', 'start_calls', 'edit_community',
  'approve_events', 'approve_budgets', 'manage_budget', 'manage_recruitment']);

create function private.can_recruit(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_head(cid) or private.has_perm(cid, 'manage_recruitment')
$$;

-- recruitment mail goes with approvals (shortlisted, slot booked, results)
create or replace function private.email_group(kind text) returns text language sql immutable set search_path = '' as $$
  select case
    when kind in ('join_request', 'accepted', 'declined', 'submission', 'changes', 'role', 'od', 'approval_request', 'advisor_joined',
                  'recruit') then 'approvals'
    when kind in ('mention', 'dm') then 'mentions'
    when kind in ('assigned', 'deadline') then 'deadlines'
    else null
  end
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.recruit_drives (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  title         text not null check (char_length(title) between 3 and 80),
  description   text not null default '' check (char_length(description) <= 2000),
  positions     text[] not null default '{}' check (cardinality(positions) <= 12),
  max_choices   smallint not null default 2 check (max_choices between 1 and 5),
  questions     jsonb not null default '[]' check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 30),
  closes_at     timestamptz not null,
  status        text not null default 'draft' check (status in ('draft', 'open', 'closed', 'published')),
  result_note   text not null default '' check (char_length(result_note) <= 500),
  published_at  timestamptz,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index recruit_drives_community_idx on public.recruit_drives (community_id, created_at desc);
create index recruit_drives_open_idx on public.recruit_drives (closes_at) where status = 'open';

create table public.recruit_applications (
  id            uuid primary key default gen_random_uuid(),
  drive_id      uuid not null references public.recruit_drives (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  positions     text[] not null default '{}',                     -- in order of preference
  answers       jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  stage         text not null default 'applied'
                check (stage in ('applied', 'shortlisted', 'selected', 'waitlisted', 'rejected', 'withdrawn')),
  offered       text,                                              -- the position they were selected for
  shortlisted_at timestamptz,                                      -- once set, the applicant keeps seeing "shortlisted" until results
  accepted_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (drive_id, user_id)
);
create index recruit_applications_drive_idx on public.recruit_applications (drive_id, stage);
create index recruit_applications_user_idx on public.recruit_applications (user_id);

-- one score and note per reviewer per applicant; applicants never see these
create table public.recruit_reviews (
  application_id uuid not null references public.recruit_applications (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  reviewer_id   uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  score         smallint not null check (score between 1 and 5),
  note          text not null default '' check (char_length(note) <= 1000),
  updated_at    timestamptz not null default now(),
  primary key (application_id, reviewer_id)
);

create table public.recruit_slots (
  id            uuid primary key default gen_random_uuid(),
  drive_id      uuid not null references public.recruit_drives (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  starts_at     timestamptz not null,
  minutes       smallint not null default 15 check (minutes between 5 and 180),
  place         text not null default '' check (char_length(place) <= 120),   -- room or meeting link
  capacity      smallint not null default 1 check (capacity between 1 and 30),
  created_at    timestamptz not null default now()
);
create index recruit_slots_drive_idx on public.recruit_slots (drive_id, starts_at);

create table public.recruit_bookings (
  application_id uuid primary key references public.recruit_applications (id) on delete cascade,
  slot_id       uuid not null references public.recruit_slots (id) on delete cascade,
  booked_at     timestamptz not null default now()
);
create index recruit_bookings_slot_idx on public.recruit_bookings (slot_id);

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
grant select, insert, delete on public.recruit_drives to authenticated;
grant update (title, description, positions, max_choices, questions, closes_at, result_note) on public.recruit_drives to authenticated;
grant select on public.recruit_applications, public.recruit_bookings to authenticated;
grant select, insert, update, delete on public.recruit_reviews to authenticated;
grant select, insert, delete on public.recruit_slots to authenticated;
grant update (starts_at, minutes, place, capacity) on public.recruit_slots to authenticated;

alter table public.recruit_drives enable row level security;
alter table public.recruit_applications enable row level security;
alter table public.recruit_reviews enable row level security;
alter table public.recruit_slots enable row level security;
alter table public.recruit_bookings enable row level security;

create policy "drives are public once opened" on public.recruit_drives for select to authenticated
  using ((status <> 'draft' and private.can_see_community(community_id)) or private.can_recruit(community_id));
create policy "recruiters create drives" on public.recruit_drives for insert to authenticated
  with check (private.can_recruit(community_id) and status = 'draft');
create policy "recruiters edit drives" on public.recruit_drives for update to authenticated
  using (private.can_recruit(community_id) and status <> 'published') with check (private.can_recruit(community_id));
-- a drive with applicants is kept for the record: close it instead
create policy "recruiters delete empty drives" on public.recruit_drives for delete to authenticated
  using (private.can_recruit(community_id)
         and not exists (select 1 from public.recruit_applications a where a.drive_id = recruit_drives.id));

create policy "recruiters see applications" on public.recruit_applications for select to authenticated
  using (private.can_recruit(community_id));
create policy "recruiters see bookings" on public.recruit_bookings for select to authenticated
  using (exists (select 1 from public.recruit_slots s where s.id = slot_id and private.can_recruit(s.community_id)));

create policy "recruiters see reviews" on public.recruit_reviews for select to authenticated
  using (private.can_recruit(community_id));
create policy "recruiters write own review" on public.recruit_reviews for insert to authenticated
  with check (private.can_recruit(community_id) and reviewer_id = (select auth.uid())
              and exists (select 1 from public.recruit_applications a where a.id = application_id and a.community_id = recruit_reviews.community_id));
create policy "recruiters edit own review" on public.recruit_reviews for update to authenticated
  using (reviewer_id = (select auth.uid()) and private.can_recruit(community_id))
  with check (reviewer_id = (select auth.uid()));
create policy "recruiters delete own review" on public.recruit_reviews for delete to authenticated
  using (reviewer_id = (select auth.uid()) and private.can_recruit(community_id));

create policy "recruiters see slots" on public.recruit_slots for select to authenticated
  using (private.can_recruit(community_id));
create policy "recruiters add slots" on public.recruit_slots for insert to authenticated
  with check (private.can_recruit(community_id)
              and exists (select 1 from public.recruit_drives d where d.id = drive_id and d.community_id = recruit_slots.community_id and d.status <> 'published'));
create policy "recruiters edit slots" on public.recruit_slots for update to authenticated
  using (private.can_recruit(community_id)) with check (private.can_recruit(community_id));
create policy "recruiters remove slots" on public.recruit_slots for delete to authenticated
  using (private.can_recruit(community_id));

-- children always carry their drive's club, so a policy on community_id can't be dodged
create function private.recruit_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select d.community_id into new.community_id from public.recruit_drives d where d.id = new.drive_id;
  if new.community_id is null then raise exception 'Drive not found.'; end if;
  return new;
end $$;
create trigger recruit_slots_fill before insert or update of drive_id on public.recruit_slots
  for each row execute function private.recruit_fill();

create function private.review_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select a.community_id into new.community_id from public.recruit_applications a where a.id = new.application_id;
  new.updated_at := now();
  return new;
end $$;
create trigger recruit_reviews_fill before insert or update on public.recruit_reviews
  for each row execute function private.review_fill();

-- a drive's status moves only through the functions below; slots can't move under people who booked them
create function private.recruit_drive_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and coalesce(current_setting('dax.recruit_ok', true), '') <> '1' then
    raise exception 'Use open, close or publish to change a drive''s status.';
  end if;
  if new.max_choices > greatest(cardinality(new.positions), 1) then new.max_choices := greatest(cardinality(new.positions), 1); end if;
  return new;
end $$;
create trigger recruit_drives_guard before update on public.recruit_drives
  for each row execute function private.recruit_drive_guard();

create function private.recruit_slot_guard() returns trigger
language plpgsql set search_path = '' as $$
declare booked integer;
begin
  select count(*) into booked from public.recruit_bookings b where b.slot_id = old.id;
  if booked > 0 and (new.starts_at <> old.starts_at or new.capacity < booked) then
    raise exception 'People already booked this slot. Add a new slot instead.';
  end if;
  return new;
end $$;
create trigger recruit_slots_guard before update on public.recruit_slots
  for each row execute function private.recruit_slot_guard();

-- ---------------------------------------------------------------------------
-- Drive lifecycle (recruiters)
-- ---------------------------------------------------------------------------
create function public.set_drive_status(drive uuid, to_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.recruit_drives;
begin
  perform private.require_user();
  select * into d from public.recruit_drives where id = drive for update;
  if d.id is null or not private.can_recruit(d.community_id) then raise exception 'Drive not found.'; end if;
  if to_status not in ('open', 'closed') then raise exception 'A drive can only be opened or closed here.'; end if;
  if d.status = 'published' then raise exception 'Results are already out for this drive.'; end if;
  if to_status = 'open' then
    if d.closes_at <= now() then raise exception 'Set a closing date in the future first.'; end if;
    if jsonb_array_length(d.questions) = 0 and cardinality(d.positions) = 0 then
      raise exception 'Add at least one position or question before opening.';
    end if;
  end if;
  perform set_config('dax.recruit_ok', '1', true);
  update public.recruit_drives set status = to_status where id = d.id;
  perform set_config('dax.recruit_ok', '', true);
  perform private.log(d.community_id, 'drive_' || to_status, d.id::text);
end $$;

-- recruiters move applicants between stages (results stay hidden from applicants until published)
create function public.set_applicant_stage(apps uuid[], to_stage text, pick text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare a record; n integer := 0; d public.recruit_drives;
begin
  perform private.require_user();
  if to_stage not in ('applied', 'shortlisted', 'selected', 'waitlisted', 'rejected') then raise exception 'Unknown stage.'; end if;
  if cardinality(apps) > 500 then raise exception 'Move at most 500 people at a time.'; end if;
  for a in select x.* from public.recruit_applications x where x.id = any (apps) for update loop
    select * into d from public.recruit_drives where id = a.drive_id;
    if not private.can_recruit(a.community_id) then raise exception 'You cannot review applications here.'; end if;
    if d.status = 'published' then raise exception 'Results are already out for this drive.'; end if;
    if a.stage = 'withdrawn' then continue; end if;
    update public.recruit_applications
      set stage = to_stage,
          offered = case when to_stage = 'selected' then coalesce(nullif(btrim(pick), ''), a.positions[1]) else null end,
          shortlisted_at = case when to_stage = 'applied' then null when to_stage = 'shortlisted' then coalesce(a.shortlisted_at, now()) else a.shortlisted_at end,
          updated_at = now()
      where id = a.id;
    -- being shortlisted is told right away, so people can book an interview
    if to_stage = 'shortlisted' and a.stage <> 'shortlisted' then
      perform private.notify(a.user_id, format('You''re shortlisted for %s. Pick an interview slot.', d.title), a.community_id,
                             jsonb_build_object('view', 'discover', 'driveId', d.id), 'recruit');
    end if;
    -- undoing a shortlist frees the slot; a decision before results keeps it, so nothing leaks early
    if to_stage = 'applied' then delete from public.recruit_bookings where application_id = a.id; end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.publish_results(drive uuid, note text default '') returns integer
language plpgsql security definer set search_path = '' as $$
declare d public.recruit_drives; a record; n integer := 0; cname text;
begin
  perform private.require_user();
  select * into d from public.recruit_drives where id = drive for update;
  if d.id is null or not private.can_recruit(d.community_id) then raise exception 'Drive not found.'; end if;
  if d.status = 'published' then raise exception 'Results are already out.'; end if;
  if exists (select 1 from public.recruit_applications x where x.drive_id = d.id and x.stage in ('applied', 'shortlisted')) then
    raise exception 'Decide on everyone first: some applicants are still applied or shortlisted.';
  end if;
  select name into cname from public.communities where id = d.community_id;
  perform set_config('dax.recruit_ok', '1', true);
  update public.recruit_drives set status = 'published', published_at = now(), result_note = left(btrim(coalesce(publish_results.note, '')), 500)
  where id = d.id;
  perform set_config('dax.recruit_ok', '', true);
  for a in select x.* from public.recruit_applications x where x.drive_id = d.id and x.stage <> 'withdrawn' loop
    perform private.notify(a.user_id,
      case a.stage
        when 'selected' then format('You''re selected for %s%s. Accept the offer to join %s.', d.title,
                                    case when a.offered is not null then ' (' || a.offered || ')' else '' end, cname)
        when 'waitlisted' then format('You''re on the waitlist for %s. %s will reach out if a place opens.', d.title, cname)
        else format('Results for %s are out. You weren''t selected this time.', d.title)
      end,
      a.community_id, jsonb_build_object('view', 'discover', 'driveId', d.id), 'recruit');
    n := n + 1;
  end loop;
  perform private.log(d.community_id, 'drive_published', d.id::text, jsonb_build_object('applicants', n));
  return n;
end $$;

-- a waitlisted person can be selected after results are out (someone said no)
create function public.promote_waitlisted(app uuid, pick text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.recruit_applications; d public.recruit_drives;
begin
  perform private.require_user();
  select * into a from public.recruit_applications where id = app for update;
  if a.id is null or not private.can_recruit(a.community_id) then raise exception 'Application not found.'; end if;
  if a.stage <> 'waitlisted' then raise exception 'Only waitlisted people can be promoted.'; end if;
  select * into d from public.recruit_drives where id = a.drive_id;
  update public.recruit_applications set stage = 'selected', offered = coalesce(nullif(btrim(pick), ''), a.positions[1]), updated_at = now()
  where id = a.id;
  if d.status = 'published' then
    perform private.notify(a.user_id, format('A place opened up: you''re selected for %s. Accept the offer to join.', d.title),
                           a.community_id, jsonb_build_object('view', 'discover', 'driveId', d.id), 'recruit');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Applicants
-- ---------------------------------------------------------------------------
create function public.apply_to_drive(drive uuid, positions text[], answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d public.recruit_drives; c public.communities; me uuid := auth.uid(); usr auth.users; err text; picks text[]; out_id uuid;
begin
  perform private.require_user();
  select * into d from public.recruit_drives where id = drive;
  if d.id is null or d.status = 'draft' or not private.can_see_community(d.community_id) then raise exception 'Drive not found.'; end if;
  if d.status <> 'open' or d.closes_at <= now() then raise exception 'Applications for this drive are closed.'; end if;
  select * into c from public.communities where id = d.community_id;
  if c.email_domain is not null then
    select * into usr from auth.users u where u.id = me;
    if usr.email_confirmed_at is null or lower(split_part(usr.email, '@', 2)) <> c.email_domain then
      raise exception 'Only people with a confirmed @% email can apply.', c.email_domain;
    end if;
  end if;
  -- keep only real positions, in the order given, no repeats
  select coalesce(array_agg(p order by o), '{}') into picks
  from (select distinct on (p) p, o from unnest(coalesce(positions, '{}')) with ordinality as t(p, o) where p = any (d.positions) order by p, o) s;
  if cardinality(d.positions) > 0 and cardinality(picks) = 0 then raise exception 'Pick at least one position.'; end if;
  if cardinality(picks) > d.max_choices then raise exception 'Pick at most % positions.', d.max_choices; end if;
  err := private.check_answers(d.questions, coalesce(answers, '{}'));
  if err is not null then raise exception '%', err; end if;
  if pg_column_size(coalesce(answers, '{}')) > 20000 then raise exception 'Your answers are too long.'; end if;

  insert into public.recruit_applications (drive_id, community_id, user_id, positions, answers)
  values (d.id, d.community_id, me, picks, coalesce(answers, '{}'))
  on conflict (drive_id, user_id) do update
    set positions = excluded.positions, answers = excluded.answers, updated_at = now(),
        stage = case when public.recruit_applications.stage = 'withdrawn' then 'applied' else public.recruit_applications.stage end,
        shortlisted_at = case when public.recruit_applications.stage = 'withdrawn' then null else public.recruit_applications.shortlisted_at end
  returning id into out_id;
  return out_id;
end $$;

create function public.withdraw_application(drive uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  update public.recruit_applications set stage = 'withdrawn', offered = null, updated_at = now()
  where drive_id = drive and user_id = auth.uid() and accepted_at is null;
  delete from public.recruit_bookings b using public.recruit_applications a
  where b.application_id = a.id and a.drive_id = drive and a.user_id = auth.uid();
end $$;

-- the applicant's own view: the result shows only once it is published (shortlisting shows at once)
create function public.my_applications() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'drive_id', d.id, 'drive', d.title, 'community_id', d.community_id,
    'club', (select c.name from public.communities c where c.id = d.community_id),
    'drive_status', d.status, 'closes_at', d.closes_at, 'positions', a.positions, 'answers', a.answers,
    'stage', case
               when a.stage = 'withdrawn' or d.status = 'published' then a.stage
               -- decided but not announced: they see only whether they were shortlisted
               when a.shortlisted_at is not null then 'shortlisted'
               else 'applied' end,
    'offered', case when d.status = 'published' and a.stage = 'selected' then a.offered end,
    'result_note', case when d.status = 'published' then d.result_note else '' end,
    'accepted_at', a.accepted_at,
    'slot', (select jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'place', s.place)
             from public.recruit_bookings b join public.recruit_slots s on s.id = b.slot_id where b.application_id = a.id)
  ) order by a.created_at desc), '[]')
  from public.recruit_applications a join public.recruit_drives d on d.id = a.drive_id
  where a.user_id = auth.uid()
$$;

-- free interview slots for a shortlisted applicant (no names of who else booked)
create function public.drive_slots(drive uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'place', s.place,
                                               'left', s.capacity - (select count(*) from public.recruit_bookings b where b.slot_id = s.id))
                            order by s.starts_at), '[]')
  from public.recruit_slots s
  where s.drive_id = drive and s.starts_at > now()
    and (exists (select 1 from public.recruit_applications a where a.drive_id = drive and a.user_id = auth.uid()
                 and a.shortlisted_at is not null and a.stage <> 'withdrawn')
         or private.can_recruit(s.community_id))
$$;

create function public.book_slot(slot uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.recruit_slots; a public.recruit_applications; d public.recruit_drives; taken integer;
begin
  perform private.require_user();
  select * into s from public.recruit_slots where id = slot for update;   -- serialises bookings on the slot
  if s.id is null then raise exception 'Slot not found.'; end if;
  select * into a from public.recruit_applications where drive_id = s.drive_id and user_id = auth.uid();
  if a.id is null or a.shortlisted_at is null or a.stage = 'withdrawn' then raise exception 'Only shortlisted applicants can book an interview.'; end if;
  select * into d from public.recruit_drives where id = s.drive_id;
  if d.status = 'published' then raise exception 'Results are already out for this drive.'; end if;
  if s.starts_at <= now() + interval '30 minutes' then raise exception 'This slot is too soon to book. Pick a later one.'; end if;
  select count(*) into taken from public.recruit_bookings b where b.slot_id = s.id and b.application_id <> a.id;
  if taken >= s.capacity then raise exception 'That slot just filled up. Pick another.'; end if;
  insert into public.recruit_bookings (application_id, slot_id) values (a.id, s.id)
  on conflict (application_id) do update set slot_id = excluded.slot_id, booked_at = now();
end $$;

create function public.cancel_booking(drive uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.recruit_bookings b using public.recruit_applications a
  where b.application_id = a.id and a.drive_id = drive and a.user_id = auth.uid()
$$;

-- accepting an offer makes you a member (in the domain you were picked for, when it is one)
create function public.accept_offer(drive uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.recruit_applications; d public.recruit_drives; dom uuid;
begin
  perform private.require_user();
  select * into a from public.recruit_applications where drive_id = drive and user_id = auth.uid() for update;
  select * into d from public.recruit_drives where id = drive;
  if a.id is null or d.status <> 'published' or a.stage <> 'selected' then raise exception 'There is no offer to accept.'; end if;
  if a.accepted_at is not null then return d.community_id; end if;
  select x.id into dom from public.domains x where x.community_id = d.community_id and lower(x.name) = lower(a.offered);
  insert into public.memberships (community_id, user_id, role_id, alias, domain_ids)
  select d.community_id, a.user_id, 'member', p.nickname, case when dom is null then '{}'::uuid[] else array[dom] end
  from public.profiles p where p.id = a.user_id
  on conflict (community_id, user_id) do update
    set domain_ids = case when dom is null or dom = any (public.memberships.domain_ids) then public.memberships.domain_ids
                          else public.memberships.domain_ids || dom end;
  insert into public.member_answers (community_id, user_id, answers) values (d.community_id, a.user_id, '{}')
  on conflict do nothing;
  delete from public.join_requests where community_id = d.community_id and user_id = a.user_id;
  update public.recruit_applications set accepted_at = now(), updated_at = now() where id = a.id;
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select h, 'recruit', format('%s accepted their offer from %s', (select nickname from public.profiles where id = a.user_id), d.title),
         d.community_id, jsonb_build_object('communityId', d.community_id, 'view', 'c:recruit', 'driveId', d.id), a.user_id
  from (select m.user_id as h from public.memberships m join public.roles r on r.community_id = m.community_id and r.id = m.role_id
        where m.community_id = d.community_id and (r.rank = 0 or 'manage_recruitment' = any (r.perms)) limit 20) x;
  perform private.log(d.community_id, 'offer_accepted', a.user_id::text, jsonb_build_object('drive', d.id));
  return d.community_id;
end $$;

-- ---------------------------------------------------------------------------
-- Recruiter dashboard: counts per stage and average scores, in one call
-- ---------------------------------------------------------------------------
create function public.drive_board(drive uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d public.recruit_drives;
begin
  select * into d from public.recruit_drives where id = drive;
  if d.id is null or not private.can_recruit(d.community_id) then raise exception 'Drive not found.'; end if;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(stage, n), '{}') from (select stage, count(*) n from public.recruit_applications where drive_id = d.id group by stage) s),
    'applicants', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'user_id', a.user_id, 'name', p.name, 'nickname', p.nickname, 'positions', a.positions, 'answers', a.answers,
        'stage', a.stage, 'offered', a.offered, 'accepted_at', a.accepted_at, 'applied_at', a.created_at,
        'score', (select round(avg(r.score), 1) from public.recruit_reviews r where r.application_id = a.id),
        'reviews', (select count(*) from public.recruit_reviews r where r.application_id = a.id),
        'my_score', (select r.score from public.recruit_reviews r where r.application_id = a.id and r.reviewer_id = auth.uid()),
        'slot', (select jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'place', s.place)
                 from public.recruit_bookings b join public.recruit_slots s on s.id = b.slot_id where b.application_id = a.id)
      ) order by a.created_at), '[]')
      from public.recruit_applications a join public.profiles p on p.id = a.user_id where a.drive_id = d.id));
end $$;

-- close drives whose date has passed (run from the same cron as the email jobs)
create function public.close_due_drives() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform set_config('dax.recruit_ok', '1', true);
  update public.recruit_drives set status = 'closed' where status = 'open' and closes_at <= now();
  get diagnostics n = row_count;
  perform set_config('dax.recruit_ok', '', true);
  return n;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.set_drive_status(uuid, text), public.set_applicant_stage(uuid[], text, text),
  public.publish_results(uuid, text), public.promote_waitlisted(uuid, text), public.apply_to_drive(uuid, text[], jsonb),
  public.withdraw_application(uuid), public.my_applications(), public.drive_slots(uuid), public.book_slot(uuid),
  public.cancel_booking(uuid), public.accept_offer(uuid), public.drive_board(uuid) to authenticated;
revoke execute on function public.close_due_drives() from authenticated;
grant execute on function public.close_due_drives() to service_role;
