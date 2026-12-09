-- dax: faculty advisor role
-- A club's faculty advisor sees everything a member sees, cannot post or edit club content, and approves events
-- (and, from the budget tracker on, budgets). Heads invite an advisor by email; the advisor accepts with a code that
-- only works for an account whose confirmed email matches. Approved events print the approval on the OD sheet.

-- ---------------------------------------------------------------------------
-- Permissions and the advisor role
-- ---------------------------------------------------------------------------
alter table public.roles drop constraint roles_perms_check;
alter table public.roles add constraint roles_perms_check check (perms <@ array[
  'assign_tasks', 'manage_tasks', 'remove_members', 'approve_members', 'manage_roles', 'post_announcements',
  'pin_posts', 'moderate_chat', 'manage_channels', 'manage_docs', 'manage_events', 'start_calls', 'edit_community',
  'approve_events', 'approve_budgets']);

create function private.ensure_advisor_role(cid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.roles (community_id, id, name, color, rank, perms, locked)
  values (cid, 'advisor', 'Faculty advisor', '#c084fc', 1, array['approve_events', 'approve_budgets'], true)
  on conflict (community_id, id) do nothing
$$;

create function private.is_advisor(cid uuid, who uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.community_id = cid
                 and m.user_id = coalesce(who, (select auth.uid())) and m.role_id = 'advisor')
$$;

-- only the RPCs below may put someone into or out of the advisor role, or change the role itself
create function private.guard_advisor_membership() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('dax.advisor_ok', true) = '1' then return new; end if;
  if (tg_op = 'INSERT' and new.role_id = 'advisor')
     or (tg_op = 'UPDATE' and (new.role_id = 'advisor') <> (old.role_id = 'advisor')) then
    raise exception 'Faculty advisors join through an advisor invite.';
  end if;
  return new;
end $$;
create trigger memberships_advisor_guard before insert or update of role_id on public.memberships
  for each row execute function private.guard_advisor_membership();

create function private.guard_advisor_role() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('dax.advisor_ok', true) = '1' then return coalesce(new, old); end if;
  if (tg_op = 'DELETE' and old.id = 'advisor') or (tg_op = 'UPDATE' and old.id = 'advisor')
     or (tg_op = 'INSERT' and new.id = 'advisor') then
    raise exception 'The faculty advisor role is fixed.';
  end if;
  -- nobody else gets approval powers: those belong to advisors (and heads, who hold every power anyway)
  if tg_op <> 'DELETE' and new.id <> 'advisor' and new.rank <> 0 and new.perms && array['approve_events', 'approve_budgets'] then
    raise exception 'Only the faculty advisor role can approve events and budgets.';
  end if;
  return coalesce(new, old);
end $$;
create trigger roles_advisor_guard before insert or update or delete on public.roles
  for each row execute function private.guard_advisor_role();

-- read-only: advisors can't write chat, posts, tasks, docs or events
create function private.advisor_read_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.community_id is not null and private.is_advisor(new.community_id) then
    raise exception 'Faculty advisors have a read-only view of the club.';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['messages', 'posts', 'tasks', 'docs', 'events', 'post_comments', 'task_comments'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function private.advisor_read_only()', t || '_advisor_ro', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Inviting an advisor
-- ---------------------------------------------------------------------------
create table public.advisor_invites (
  code          text primary key check (code ~ '^[A-Z2-9]{8}$'),
  community_id  uuid not null references public.communities (id) on delete cascade,
  email         text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_by    uuid references public.profiles (id) on delete set null,
  expires_at    timestamptz not null default now() + interval '14 days',
  used_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index advisor_invites_community_idx on public.advisor_invites (community_id);
grant select, delete on public.advisor_invites to authenticated;
alter table public.advisor_invites enable row level security;
create policy "heads see advisor invites" on public.advisor_invites for select to authenticated using (private.is_head(community_id));
create policy "heads revoke advisor invites" on public.advisor_invites for delete to authenticated using (private.is_head(community_id));

create function public.invite_advisor(cid uuid, advisor_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare new_code text; e text := lower(btrim(advisor_email));
begin
  perform private.require_user();
  if not private.is_head(cid) then raise exception 'Only heads can invite a faculty advisor.'; end if;
  if (select kind from public.communities where id = cid) <> 'club' then raise exception 'Only clubs have faculty advisors.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter the advisor''s email address.'; end if;
  if (select count(*) from public.memberships where community_id = cid and role_id = 'advisor')
     + (select count(*) from public.advisor_invites where community_id = cid and used_at is null and expires_at > now()) >= 3 then
    raise exception 'A club can have up to 3 faculty advisors, including open invites.';
  end if;
  loop
    new_code := private.gen_code();
    exit when not exists (select 1 from public.advisor_invites where code = new_code);
  end loop;
  insert into public.advisor_invites (code, community_id, email, created_by) values (new_code, cid, e, auth.uid());
  perform private.log(cid, 'invite_advisor', e);
  return new_code;
end $$;

create function public.accept_advisor_invite(invite text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); inv public.advisor_invites; usr auth.users; nick text;
begin
  select * into inv from public.advisor_invites where code = upper(btrim(invite)) for update;
  if inv.code is null or inv.used_at is not null or inv.expires_at < now() then raise exception 'That advisor invite has expired or been used.'; end if;
  select * into usr from auth.users where id = me;
  if usr.email_confirmed_at is null or lower(usr.email) <> inv.email then
    raise exception 'This invite is for %. Sign in with that email (and confirm it) to accept.', inv.email;
  end if;
  perform set_config('dax.advisor_ok', '1', true);
  perform private.ensure_advisor_role(inv.community_id);
  select p.name into nick from public.profiles p where p.id = me;
  insert into public.memberships (community_id, user_id, role_id, alias)
  values (inv.community_id, me, 'advisor', left(coalesce(nick, 'Advisor'), 24))
  on conflict (community_id, user_id) do update set role_id = 'advisor';
  insert into public.member_answers (community_id, user_id) values (inv.community_id, me) on conflict do nothing;
  update public.advisor_invites set used_at = now() where code = inv.code;
  perform set_config('dax.advisor_ok', '', true);
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select h, 'advisor_joined', format('%s joined %s as faculty advisor', coalesce(nick, 'Your advisor'), c.name), c.id,
         jsonb_build_object('communityId', c.id, 'view', 'c:members'), me
  from public.communities c, private.holders(c.id, 'manage_roles', 10) h where c.id = inv.community_id;
  perform private.log(inv.community_id, 'advisor_joined', me::text);
  return inv.community_id;
end $$;

-- heads remove an advisor (remove_member works too; this also works when the head isn't ranked above them)
create function public.remove_advisor(cid uuid, target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_head(cid) then raise exception 'Only heads can remove a faculty advisor.'; end if;
  if not private.is_advisor(cid, target) then raise exception 'That person is not this club''s advisor.'; end if;
  perform set_config('dax.advisor_ok', '1', true);
  delete from public.memberships where community_id = cid and user_id = target;
  perform set_config('dax.advisor_ok', '', true);
  perform private.log(cid, 'remove_advisor', target::text);
end $$;

-- ---------------------------------------------------------------------------
-- Event approval
-- ---------------------------------------------------------------------------
alter table public.communities add column require_event_approval boolean not null default false;
grant update (require_event_approval) on public.communities to authenticated;

alter table public.events
  add column approval text not null default 'none' check (approval in ('none', 'pending', 'approved', 'rejected')),
  add column approval_note text not null default '' check (char_length(approval_note) <= 300),
  add column approved_by uuid references public.profiles (id) on delete set null,
  add column approved_at timestamptz;
create index events_pending_idx on public.events (community_id) where approval = 'pending';

-- new events need approval when the club asks for it and has an advisor; changing time or place asks again
create function private.events_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare needs boolean;
begin
  if current_setting('dax.approval_ok', true) = '1' then return new; end if;
  select c.require_event_approval and exists (select 1 from public.memberships m where m.community_id = c.id and m.role_id = 'advisor')
  into needs from public.communities c where c.id = new.community_id;
  if tg_op = 'INSERT' then
    new.approval := case when needs then 'pending' else 'none' end;
    new.approval_note := ''; new.approved_by := null; new.approved_at := null;
  elsif (new.approval, new.approval_note, new.approved_by, new.approved_at) is distinct from (old.approval, old.approval_note, old.approved_by, old.approved_at) then
    raise exception 'Event approval is decided by the faculty advisor.';
  elsif needs and (new.starts_at, new.ends_at, new.place, new.title) is distinct from (old.starts_at, old.ends_at, old.place, old.title) then
    new.approval := 'pending'; new.approved_by := null; new.approved_at := null; new.approval_note := 'Changed after approval';
  end if;
  return new;
end $$;
create trigger events_approval before insert or update on public.events for each row execute function private.events_approval();

-- tell advisors when something needs them
create function private.events_approval_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.approval = 'pending' and (tg_op = 'INSERT' or old.approval <> 'pending') then
    insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
    select m.user_id, 'approval_request', format('%s asks you to approve "%s"', c.name, new.title), c.id,
           jsonb_build_object('view', 'advisor'), auth.uid()
    from public.memberships m join public.communities c on c.id = m.community_id
    where m.community_id = new.community_id and m.role_id = 'advisor';
  end if;
  return null;
end $$;
create trigger events_approval_notify after insert or update of approval on public.events
  for each row execute function private.events_approval_notify();

create function public.decide_event(event uuid, approve boolean, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); e public.events;
begin
  select * into e from public.events where id = event for update;
  if e.id is null or not private.has_perm(e.community_id, 'approve_events') then raise exception 'Only the faculty advisor can approve events.'; end if;
  if e.approval not in ('pending', 'rejected', 'approved') then raise exception 'This event does not need approval.'; end if;
  if not approve and btrim(coalesce(note, '')) = '' then raise exception 'Say why, so the club can fix it.'; end if;
  perform set_config('dax.approval_ok', '1', true);
  update public.events set approval = case when approve then 'approved' else 'rejected' end,
    approval_note = left(btrim(coalesce(note, '')), 300), approved_by = me, approved_at = now()
  where id = event;
  perform set_config('dax.approval_ok', '', true);
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select distinct u, case when approve then 'accepted' else 'changes' end,
         format('"%s" was %s by your faculty advisor%s', e.title, case when approve then 'approved' else 'not approved' end,
                case when btrim(coalesce(note, '')) <> '' then ': ' || btrim(note) else '' end),
         e.community_id, jsonb_build_object('communityId', e.community_id, 'view', 'c:events'), me
  from (select e.created_by u union select private.holders(e.community_id, 'manage_events', 10)) x
  where u is not null and u <> me;
  perform private.log(e.community_id, case when approve then 'approve_event' else 'reject_event' end, e.id::text);
end $$;

-- no check-ins until approved (when approval applies)
create function private.rsvp_needs_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.attended_at is not null and (tg_op = 'INSERT' or old.attended_at is null)
     and (select approval from public.events where id = new.event_id) in ('pending', 'rejected') then
    raise exception 'Check-in opens once the faculty advisor approves this event.';
  end if;
  return new;
end $$;
create trigger event_rsvps_approval before insert or update of attended_at on public.event_rsvps
  for each row execute function private.rsvp_needs_approval();

-- the advisor's inbox: everything waiting on them, across their clubs
create function public.advisor_inbox() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'members', c.member_count,
                         'require_event_approval', c.require_event_approval) order by c.name)
              from public.memberships m join public.communities c on c.id = m.community_id
              where m.user_id = auth.uid() and m.role_id = 'advisor'), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'community_id', e.community_id, 'club', c.name, 'title', e.title,
                          'description', e.description, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'place', e.place,
                          'capacity', e.capacity, 'note', e.approval_note,
                          'by', private.alias_of(e.community_id, e.created_by)) order by e.starts_at)
              from public.events e join public.communities c on c.id = e.community_id
              join public.memberships m on m.community_id = e.community_id and m.user_id = auth.uid() and m.role_id = 'advisor'
              where e.approval = 'pending'), '[]')
  )
$$;

-- OD sheets: only for approved (or approval-free) events, and they carry the approval
create or replace function public.od_sheet(event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.events; s jsonb;
begin
  perform private.require_user();
  select * into e from public.events where id = event;
  if e.id is not null and private.has_perm(e.community_id, 'manage_events') and e.approval in ('pending', 'rejected') then
    raise exception 'The faculty advisor has to approve this event before its OD sheet can be made.';
  end if;
  s := private.od_sheet_base(event);
  if e.approval = 'approved' then
    s := jsonb_set(s, '{event,approved_by}', to_jsonb((select p.name from public.profiles p where p.id = e.approved_by)));
    s := jsonb_set(s, '{event,approved_at}', to_jsonb(e.approved_at));
  end if;
  return s;
end $$;

revoke execute on function public.invite_advisor(uuid, text), public.accept_advisor_invite(text), public.remove_advisor(uuid, uuid),
  public.decide_event(uuid, boolean, text), public.advisor_inbox() from public, anon;
grant execute on function public.invite_advisor(uuid, text), public.accept_advisor_invite(text), public.remove_advisor(uuid, uuid),
  public.decide_event(uuid, boolean, text), public.advisor_inbox() to authenticated;
