-- dax: server-side rules, RPCs and notifications
-- RPCs are SECURITY DEFINER with an empty search_path and check auth.uid() themselves.
-- Triggers keep derived data (counts, points, notifications) correct no matter which client wrote the row.

-- ---------------------------------------------------------------------------
-- Small utilities
-- ---------------------------------------------------------------------------
create function private.uuid_or_null(t text) returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

create function private.me() returns uuid language sql stable set search_path = '' as $$
  select coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
$$;

create function private.require_user() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return auth.uid();
end $$;

create function private.alias_of(cid uuid, who uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select m.alias from public.memberships m where m.community_id = cid and m.user_id = who),
    (select p.nickname from public.profiles p where p.id = who),
    'Someone')
$$;

create function private.notify(target uuid, body text, cid uuid default null, link jsonb default '{}', kind text default 'info')
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select target, kind, left(body, 300), cid, link, auth.uid()
  where target is distinct from auth.uid()
$$;

-- people in a community holding a permission (capped so one action can never fan out without limit)
create function private.holders(cid uuid, perm text, cap integer default 50) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.user_id from public.memberships m
  join public.roles r on r.community_id = m.community_id and r.id = m.role_id
  where m.community_id = cid and perm = any (r.perms)
  order by r.rank, m.joined_at
  limit cap
$$;

create function private.log(cid uuid, action text, target text, detail jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (community_id, actor_id, action, target_id, detail) values (cid, auth.uid(), action, target, detail)
$$;

-- does a set of answers satisfy the club's required questions?
create function private.check_answers(qs jsonb, a jsonb) returns text
language plpgsql stable set search_path = '' as $$
declare q jsonb; v jsonb;
begin
  for q in select * from jsonb_array_elements(coalesce(qs, '[]')) loop
    if coalesce((q ->> 'required')::boolean, false) then
      v := a -> (q ->> 'id');
      if v is null or v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb
         or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '') then
        return format('Please answer "%s".', q ->> 'label');
      end if;
    end if;
  end loop;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- New accounts: a profile row for every auth user (email sign-up and Google)
-- ---------------------------------------------------------------------------
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}');
  nick text := regexp_replace(coalesce(meta ->> 'nickname', split_part(new.email, '@', 1), 'user'), '[^A-Za-z0-9_.]', '', 'g');
  nm text := left(btrim(coalesce(meta ->> 'name', meta ->> 'full_name', split_part(new.email, '@', 1), 'New member')), 60);
begin
  nick := left(nick, 14);
  if char_length(nick) < 3 then nick := nick || 'user'; end if;
  -- keep the chosen nickname if free, otherwise add digits
  while exists (select 1 from public.profiles p where lower(p.nickname) = lower(nick)) loop
    nick := left(nick, 14) || (floor(random() * 90000) + 10000)::int::text;
  end loop;
  insert into public.profiles (id, name, nickname, hue, consent_at)
  values (new.id, coalesce(nullif(nm, ''), 'New member'), nick, floor(random() * 360)::int,
          case when (meta ->> 'consent') = 'true' then now() end);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- People: public cards with real names hidden per privacy
-- ---------------------------------------------------------------------------
create function public.people(ids uuid[])
returns table (id uuid, nickname text, name text, hue smallint, bio text, interests text[], languages text[], privacy text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nickname, case when private.can_see_name(p.id) then p.name end, p.hue, p.bio, p.interests, p.languages,
         case when p.id = auth.uid() then p.privacy end, p.created_at
  from public.profiles p
  where auth.uid() is not null and p.id = any (ids[1:500])
$$;

create function public.find_person(nick text)
returns table (id uuid, nickname text, hue smallint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nickname, p.hue from public.profiles p
  where auth.uid() is not null and lower(p.nickname) = lower(btrim(ltrim(nick, '@')))
$$;

-- ---------------------------------------------------------------------------
-- Communities
-- ---------------------------------------------------------------------------
create function private.gen_code() returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 8)
$$;

-- p: {name, kind, tagline, tags, color, join_policy, questions, verify: {institution, official_name, contact, note}}
create function public.create_community(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  cid uuid := coalesce(private.uuid_or_null(p ->> 'id'), gen_random_uuid());
  k text := coalesce(p ->> 'kind', 'club');
  nm text := btrim(p ->> 'name');
  made integer;
begin
  -- a light brake on spam: 5 new communities a day per person
  select count(*) into made from public.communities c where c.created_by = me and c.created_at > now() - interval '1 day';
  if made >= 5 then raise exception 'You have made a lot of communities today. Try again tomorrow.'; end if;

  insert into public.communities (id, name, kind, tagline, tags, color, join_policy, questions, created_by)
  values (cid, nm, k, left(btrim(coalesce(p ->> 'tagline', '')), 120),
          coalesce(array(select left(jsonb_array_elements_text(p -> 'tags'), 30) limit 12), '{}'),
          coalesce(p ->> 'color', '#4f8cff'), coalesce(p ->> 'join_policy', 'approval'),
          coalesce(p -> 'questions', '[]'), me);

  insert into public.roles (community_id, id, name, color, rank, perms, locked) values
    (cid, 'head', case when k = 'club' then 'Head' else 'Owner' end, '#f5b544', 0,
       array['assign_tasks','manage_tasks','remove_members','approve_members','manage_roles','post_announcements','pin_posts','moderate_chat','manage_channels','manage_docs','manage_events','start_calls','edit_community'], true),
    (cid, 'core', case when k = 'club' then 'Senior core' else 'Moderator' end, '#6ea8ff', 1,
       array['assign_tasks','manage_tasks','approve_members','post_announcements','pin_posts','moderate_chat','manage_docs','manage_events','start_calls'], false),
    (cid, 'member', 'Member', '#9aa4b2', case when k = 'club' then 3 else 2 end, array['start_calls'], false);
  if k = 'club' then
    insert into public.roles (community_id, id, name, color, rank, perms) values
      (cid, 'junior', 'Junior core', '#5ec9a8', 2, array['assign_tasks','manage_docs','manage_events','start_calls']);
  end if;

  insert into public.channels (community_id, name, kind, topic, heads_only, position) values
    (cid, 'announcements', 'text', 'Only heads and core can post here', true, 0),
    (cid, 'general', 'text', 'Say hi', false, 1);

  insert into public.memberships (community_id, user_id, role_id, alias)
  select cid, me, 'head', pr.nickname from public.profiles pr where pr.id = me;
  insert into public.member_answers (community_id, user_id) values (cid, me);

  insert into public.posts (community_id, author_id, kind, text, pinned)
  values (cid, me, 'announcement', format('Welcome to %s! Invite your people from Members to get started.', nm), true);

  if p ? 'verify' and jsonb_typeof(p -> 'verify') = 'object' then
    perform public.request_verification(cid, p -> 'verify' ->> 'institution', p -> 'verify' ->> 'official_name',
                                        coalesce(p -> 'verify' ->> 'contact', ''), coalesce(p -> 'verify' ->> 'note', ''));
  end if;
  return cid;
end $$;

-- a short public page shown before someone applies: about, heads, upcoming events, latest announcements
create function public.community_preview(cid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or not private.can_see_community(cid) then null else jsonb_build_object(
    'community', to_jsonb(c) - 'questions' || jsonb_build_object('questions', c.questions),
    'heads', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'alias', m.alias, 'role', r.name) order by r.rank, m.joined_at)
                       from public.memberships m join public.roles r on r.community_id = m.community_id and r.id = m.role_id
                       where m.community_id = cid and r.rank <= 1 limit 8), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'place', e.place) order by e.starts_at)
                        from (select * from public.events e where e.community_id = cid and e.starts_at > now() order by e.starts_at limit 3) e), '[]'),
    'announcements', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'text', left(p.text, 280), 'created_at', p.created_at) order by p.created_at desc)
                               from (select * from public.posts p where p.community_id = cid and p.kind = 'announcement' order by p.created_at desc limit 3) p), '[]'),
    'my_request', (select jsonb_build_object('status', j.status, 'reason', j.reason) from public.join_requests j where j.community_id = cid and j.user_id = auth.uid())
  ) end
  from public.communities c where c.id = cid
$$;

create function public.preview_invite(invite text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare inv public.community_invites;
begin
  perform private.require_user();
  select * into inv from public.community_invites i where i.code = upper(btrim(invite));
  if inv.code is null or inv.expires_at < now() or (inv.max_uses is not null and inv.uses >= inv.max_uses) then
    return null;
  end if;
  return jsonb_build_object('community_id', inv.community_id,
    'community', (select to_jsonb(c) from public.communities c where c.id = inv.community_id));
end $$;

-- join or apply. An invite code skips approval but never the join questions or the college email rule.
create function public.join_community(cid uuid, note text default '', answers jsonb default '{}', invite text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  c public.communities;
  inv public.community_invites;
  err text;
  usr auth.users;
begin
  select * into c from public.communities where id = cid;
  if c.id is null then raise exception 'That community does not exist.'; end if;
  if exists (select 1 from public.memberships m where m.community_id = cid and m.user_id = me) then return 'already'; end if;

  if invite is not null then
    select * into inv from public.community_invites i
      where i.code = upper(btrim(invite)) and i.community_id = cid and i.expires_at > now()
        and (i.max_uses is null or i.uses < i.max_uses)
      for update;
    if inv.code is null then raise exception 'That invite has expired or been used up.'; end if;
  elsif not c.listed then
    raise exception 'This community is invite-only.';
  end if;

  if c.email_domain is not null then
    select * into usr from auth.users u where u.id = me;
    if usr.email_confirmed_at is null or lower(split_part(usr.email, '@', 2)) <> c.email_domain then
      raise exception 'Only people with a confirmed @% email can join.', c.email_domain;
    end if;
  end if;

  err := private.check_answers(c.questions, coalesce(answers, '{}'));
  if err is not null then raise exception '%', err; end if;

  if c.join_policy = 'open' or inv.code is not null then
    insert into public.memberships (community_id, user_id, role_id, alias)
    select cid, me, 'member', p.nickname from public.profiles p where p.id = me;
    insert into public.member_answers (community_id, user_id, answers) values (cid, me, coalesce(answers, '{}'));
    delete from public.join_requests where community_id = cid and user_id = me;
    if inv.code is not null then
      update public.community_invites set uses = uses + 1 where code = inv.code;
    end if;
    return 'joined';
  end if;

  if exists (select 1 from public.join_requests j where j.community_id = cid and j.user_id = me and j.status = 'pending') then
    return 'requested';
  end if;
  -- a declined applicant may apply again after a day
  if exists (select 1 from public.join_requests j where j.community_id = cid and j.user_id = me and j.status = 'declined'
             and j.decided_at > now() - interval '1 day') then
    raise exception 'Your last request was declined. You can apply again tomorrow.';
  end if;
  insert into public.join_requests (community_id, user_id, note, answers)
  values (cid, me, left(btrim(coalesce(note, '')), 300), coalesce(answers, '{}'))
  on conflict (community_id, user_id) do update
    set note = excluded.note, answers = excluded.answers, status = 'pending', reason = '', decided_by = null, decided_at = null, created_at = now();

  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select h, 'join_request', format('%s asked to join %s', (select nickname from public.profiles where id = me), c.name), cid,
         jsonb_build_object('communityId', cid, 'view', 'c:members'), me
  from private.holders(cid, 'approve_members', 20) h;
  return 'requested';
end $$;

create function public.decide_request(request_id uuid, approve boolean, why text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare r public.join_requests; cname text;
begin
  perform private.require_user();
  select * into r from public.join_requests where id = request_id for update;
  if r.id is null or r.status <> 'pending' then raise exception 'That request is no longer open.'; end if;
  if not private.has_perm(r.community_id, 'approve_members') then raise exception 'You cannot approve members here.'; end if;
  select name into cname from public.communities where id = r.community_id;
  if approve then
    insert into public.memberships (community_id, user_id, role_id, alias)
    select r.community_id, r.user_id, 'member', p.nickname from public.profiles p where p.id = r.user_id
    on conflict do nothing;
    insert into public.member_answers (community_id, user_id, answers) values (r.community_id, r.user_id, r.answers)
    on conflict (community_id, user_id) do update set answers = excluded.answers;
    delete from public.join_requests where id = r.id;
    perform private.notify(r.user_id, format('You were accepted into %s', cname), r.community_id,
                           jsonb_build_object('communityId', r.community_id, 'view', 'c:about'), 'accepted');
  else
    update public.join_requests set status = 'declined', reason = left(btrim(coalesce(why, '')), 300), decided_by = auth.uid(), decided_at = now()
    where id = r.id;
    perform private.notify(r.user_id, format('Your request to join %s was not accepted%s', cname,
                           case when btrim(coalesce(why, '')) <> '' then ': ' || btrim(why) else '' end), r.community_id,
                           jsonb_build_object('view', 'discover'), 'declined');
  end if;
  perform private.log(r.community_id, case when approve then 'approve_member' else 'decline_member' end, r.user_id::text);
end $$;

create function public.create_invite(cid uuid, days integer default 7, uses integer default null) returns text
language plpgsql security definer set search_path = '' as $$
declare new_code text;
begin
  perform private.require_user();
  if not private.has_perm(cid, 'approve_members') then raise exception 'Only people who approve members can make invites.'; end if;
  if (select count(*) from public.community_invites i where i.community_id = cid and i.expires_at > now()) >= 20 then
    raise exception 'This community has 20 live invites. Revoke some first.';
  end if;
  loop
    new_code := private.gen_code();
    exit when not exists (select 1 from public.community_invites where community_invites.code = new_code);
  end loop;
  insert into public.community_invites (code, community_id, created_by, expires_at, max_uses)
  values (new_code, cid, auth.uid(), now() + make_interval(days => least(greatest(coalesce(days, 7), 1), 30)), uses);
  perform private.log(cid, 'create_invite', new_code);
  return new_code;
end $$;

create function public.leave_community(cid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if private.rank_of(cid, me) = 0 and (select count(*) from public.memberships m where m.community_id = cid and m.role_id = 'head') < 2 then
    raise exception 'You are the only head. Make someone else head before leaving.';
  end if;
  delete from public.task_assignees where community_id = cid and user_id = me;
  delete from public.memberships where community_id = cid and user_id = me;
end $$;

create function public.remove_member(cid uuid, target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if target = me or not private.has_perm(cid, 'remove_members') then raise exception 'You cannot remove this member.'; end if;
  if coalesce(private.rank_of(cid, target), 99) <= private.rank_of(cid, me) then
    raise exception 'You can only remove people below you.';
  end if;
  delete from public.task_assignees where community_id = cid and user_id = target;
  delete from public.memberships where community_id = cid and user_id = target;
  perform private.log(cid, 'remove_member', target::text);
end $$;

create function public.set_member_role(cid uuid, target uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  my_rank smallint := private.rank_of(cid, me);
  cur_rank smallint := private.rank_of(cid, target);
  to_rank smallint;
  to_name text;
begin
  if not private.has_perm(cid, 'manage_roles') then raise exception 'You cannot change roles here.'; end if;
  select rank, name into to_rank, to_name from public.roles where community_id = cid and id = new_role;
  if to_rank is null or cur_rank is null then raise exception 'Unknown role or member.'; end if;
  -- nobody raises someone above themselves; only heads touch people at or above their own rank
  if to_rank < my_rank or (cur_rank <= my_rank and my_rank <> 0) then raise exception 'You cannot make that change.'; end if;
  if cur_rank = 0 and to_rank <> 0 and (select count(*) from public.memberships where community_id = cid and role_id = 'head') < 2 then
    raise exception 'A community always needs one head.';
  end if;
  update public.memberships set role_id = new_role where community_id = cid and user_id = target;
  perform private.notify(target, format('You are now %s in %s', to_name, (select name from public.communities where id = cid)), cid,
                         jsonb_build_object('communityId', cid, 'view', 'c:members'), 'role');
  perform private.log(cid, 'set_role', target::text, jsonb_build_object('role', new_role));
end $$;

create function public.add_role(cid uuid, role_name text, role_color text, role_id text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare rid text := coalesce(role_id, 'r' || substr(md5(gen_random_uuid()::text), 1, 8)); low smallint;
begin
  perform private.require_user();
  if not private.has_perm(cid, 'manage_roles') then raise exception 'You cannot manage roles here.'; end if;
  if (select count(*) from public.roles where community_id = cid) >= 20 then raise exception 'A community can have 20 roles.'; end if;
  select max(rank) into low from public.roles where community_id = cid;
  -- the new role sits just above the lowest one
  update public.roles set rank = rank + 1 where community_id = cid and rank >= low;
  insert into public.roles (community_id, id, name, color, rank, perms) values (cid, rid, left(btrim(role_name), 24), role_color, low, array['start_calls']);
  perform private.log(cid, 'add_role', rid, jsonb_build_object('name', role_name));
  return rid;
end $$;

create function public.delete_role(cid uuid, rid text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_perm(cid, 'manage_roles') then raise exception 'You cannot manage roles here.'; end if;
  if rid in ('head', 'member') or (select locked from public.roles where community_id = cid and id = rid) then
    raise exception 'That role cannot be deleted.';
  end if;
  update public.memberships set role_id = 'member' where community_id = cid and role_id = rid;
  delete from public.roles where community_id = cid and id = rid;
  perform private.log(cid, 'delete_role', rid);
end $$;

create function public.add_folder(cid uuid, folder text) returns void
language plpgsql security definer set search_path = '' as $$
declare f text := left(btrim(folder), 30);
begin
  perform private.require_user();
  if not private.has_perm(cid, 'manage_docs') then raise exception 'You cannot make folders here.'; end if;
  if f = '' then return; end if;
  update public.communities set folders = folders || f where id = cid and not (f = any (folders));
end $$;

-- ---------------------------------------------------------------------------
-- Verification by the dax team
-- ---------------------------------------------------------------------------
create function public.request_verification(cid uuid, institution text, official_name text, contact text default '', note text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_head(cid) then raise exception 'Only a head can ask for verification.'; end if;
  insert into public.community_verifications (community_id, status, institution, official_name, contact, note, requested_by)
  values (cid, 'pending', left(btrim(institution), 80), left(btrim(official_name), 80), left(btrim(contact), 80), left(btrim(note), 300), auth.uid())
  on conflict (community_id) do update set status = 'pending', institution = excluded.institution, official_name = excluded.official_name,
    contact = excluded.contact, note = excluded.note, reason = '', requested_by = excluded.requested_by, requested_at = now(),
    reviewed_by = null, reviewed_at = null;
  update public.communities set verify_status = 'pending' where id = cid;
end $$;

create function public.review_verification(cid uuid, approve boolean, why text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v public.community_verifications; cname text;
begin
  perform private.require_user();
  if not private.is_admin() then raise exception 'Only the dax team reviews verification.'; end if;
  select * into v from public.community_verifications where community_id = cid for update;
  if v.status is distinct from 'pending' then raise exception 'Nothing to review.'; end if;
  update public.community_verifications set status = case when approve then 'verified' else 'rejected' end,
    reason = left(btrim(coalesce(why, '')), 300), reviewed_by = auth.uid(), reviewed_at = now() where community_id = cid;
  update public.communities set verify_status = case when approve then 'verified' else 'rejected' end,
    verify_institution = case when approve then v.institution else '' end
  where id = cid returning name into cname;
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select m.user_id, 'verification',
         case when approve then format('%s is now verified by %s', cname, v.institution)
              else format('Verification for %s was not approved%s', cname, case when btrim(coalesce(why, '')) <> '' then ': ' || btrim(why) else '' end) end,
         cid, jsonb_build_object('communityId', cid, 'view', 'c:settings'), auth.uid()
  from public.memberships m where m.community_id = cid and m.role_id = 'head';
end $$;

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------
-- Assignees may only move their task between To do and In progress and tick its checklist.
-- Creators and task managers change anything. RPCs (submit/review) run as the owner and skip this.
create function private.tasks_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  me uuid := auth.uid();
  full_rights boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    if new.status = 'done' and old.status <> 'done' then new.done_at := now(); end if;
    if new.status <> 'done' then new.done_at := null; end if;
    return new;
  end if;
  full_rights := old.created_by = me or private.has_perm(old.community_id, 'manage_tasks');
  if new.community_id <> old.community_id then raise exception 'Tasks cannot move between communities.'; end if;
  if not full_rights then
    if (new.title, new.description, new.priority, new.due, new.labels, new.domain_id, new.points)
       is distinct from (old.title, old.description, old.priority, old.due, old.labels, old.domain_id, old.points) then
      raise exception 'Only the person who set this task can change its details.';
    end if;
    if new.status <> old.status and not (old.status in ('todo', 'doing') and new.status in ('todo', 'doing')) then
      raise exception 'Hand in your work instead. The person who set the task marks it done.';
    end if;
  end if;
  if new.points <> old.points and not private.has_perm(old.community_id, 'assign_tasks') then
    raise exception 'Only people who assign tasks can change points.';
  end if;
  if new.status = 'done' and old.status <> 'done' then new.done_at := now(); end if;
  if new.status <> 'done' then new.done_at := null; end if;
  return new;
end $$;
create trigger tasks_guard before update on public.tasks for each row execute function private.tasks_guard();

-- Points always follow task state: done = awarded, reopened = taken back, points edited = adjusted.
-- Nobody earns points for approving their own solo task without task-manager rights.
create function private.tasks_sync_awards() returns trigger
language plpgsql security definer set search_path = '' as $$
declare approver uuid := auth.uid(); n integer; cname text;
begin
  if new.status = 'done' and new.points > 0 then
    select count(*) into n from public.task_assignees where task_id = new.id;
    if n = 1 and exists (select 1 from public.task_assignees where task_id = new.id and user_id = approver)
       and not private.has_perm(new.community_id, 'manage_tasks') then
      delete from public.awards where task_id = new.id;
      return new;
    end if;
    delete from public.awards a where a.task_id = new.id and not exists (select 1 from public.task_assignees t where t.task_id = new.id and t.user_id = a.user_id);
    update public.awards set points = new.points where task_id = new.id and points <> new.points;
    select name into cname from public.communities where id = new.community_id;
    with added as (
      insert into public.awards (task_id, user_id, community_id, points)
      select new.id, t.user_id, new.community_id, new.points from public.task_assignees t where t.task_id = new.id
      on conflict (task_id, user_id) do nothing
      returning user_id
    )
    insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
    select a.user_id, 'points', format('+%s points: "%s" was approved in %s', new.points, new.title, cname), new.community_id,
           jsonb_build_object('communityId', new.community_id, 'view', 'c:tasks', 'taskId', new.id), approver
    from added a where a.user_id is distinct from approver;
  else
    delete from public.awards where task_id = new.id;
  end if;
  return new;
end $$;
create trigger tasks_sync_awards after update of status, points on public.tasks
  for each row when (old.status is distinct from new.status or old.points is distinct from new.points)
  execute function private.tasks_sync_awards();

create function private.awards_points() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.memberships set points = points - old.points where community_id = old.community_id and user_id = old.user_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.memberships set points = points + new.points where community_id = new.community_id and user_id = new.user_id;
  end if;
  return null;
end $$;
create trigger awards_points after insert or update or delete on public.awards for each row execute function private.awards_points();

create function private.task_assignee_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select community_id into new.community_id from public.tasks where id = new.task_id;
  return new;
end $$;
create trigger task_assignees_fill before insert on public.task_assignees for each row execute function private.task_assignee_fill();

create function private.task_assignee_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = new.task_id;
  perform private.notify(new.user_id, format('%s assigned you "%s" in %s', private.alias_of(t.community_id, auth.uid()), t.title,
                         (select name from public.communities where id = t.community_id)), t.community_id,
                         jsonb_build_object('communityId', t.community_id, 'view', 'c:tasks', 'taskId', t.id), 'assigned');
  return null;
end $$;
create trigger task_assignees_notify after insert on public.task_assignees for each row execute function private.task_assignee_notify();

create function private.task_comment_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select community_id into new.community_id from public.tasks where id = new.task_id;
  elsif new.text is distinct from old.text then
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger task_comments_fill before insert or update on public.task_comments for each row execute function private.task_comment_fill();

create function private.task_comment_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = new.task_id;
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select distinct u, 'task_comment', format('%s commented on "%s"', private.alias_of(t.community_id, new.author_id), t.title), t.community_id,
         jsonb_build_object('communityId', t.community_id, 'view', 'c:tasks', 'taskId', t.id), new.author_id
  from (select user_id as u from public.task_assignees where task_id = t.id union select t.created_by) x
  where u is not null and u <> new.author_id;
  return null;
end $$;
create trigger task_comments_notify after insert on public.task_comments for each row execute function private.task_comment_notify();

create function public.submit_task(task uuid, note text, files jsonb default '[]') returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); t public.tasks; sid uuid := gen_random_uuid();
begin
  select * into t from public.tasks where id = task for update;
  if t.id is null then raise exception 'Task not found.'; end if;
  if not exists (select 1 from public.task_assignees where task_id = task and user_id = me) then
    raise exception 'Only people assigned to this task can hand in work.';
  end if;
  if t.status = 'done' then raise exception 'This task is already done.'; end if;
  if btrim(coalesce(note, '')) = '' and jsonb_array_length(coalesce(files, '[]')) = 0 then raise exception 'Add a note or a file.'; end if;
  insert into public.submissions (id, task_id, community_id, user_id, note, files)
  values (sid, task, t.community_id, me, left(btrim(coalesce(note, '')), 2000), coalesce(files, '[]'));
  update public.tasks set status = 'review' where id = task;
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select distinct u, 'submission', format('%s handed in work on "%s"', private.alias_of(t.community_id, me), t.title), t.community_id,
         jsonb_build_object('communityId', t.community_id, 'view', 'c:tasks', 'taskId', t.id), me
  from (select t.created_by as u union select private.holders(t.community_id, 'manage_tasks', 10)) x
  where u is not null and u <> me;
  return sid;
end $$;

create function public.review_submission(submission uuid, approve boolean, feedback text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); s public.submissions; t public.tasks;
begin
  select * into s from public.submissions where id = submission for update;
  if s.id is null or s.status <> 'pending' then raise exception 'That submission was already reviewed.'; end if;
  select * into t from public.tasks where id = s.task_id for update;
  if not (t.created_by = me or private.has_perm(t.community_id, 'manage_tasks')) then raise exception 'You cannot review this work.'; end if;
  update public.submissions set status = case when approve then 'approved' else 'changes' end,
    feedback = left(btrim(coalesce(review_submission.feedback, '')), 1000), reviewed_by = me, reviewed_at = now() where id = s.id;
  if approve then
    update public.tasks set status = 'done' where id = t.id;
  else
    update public.tasks set status = 'doing' where id = t.id;
    perform private.notify(s.user_id, format('Changes requested on "%s"%s', t.title,
      case when btrim(coalesce(review_submission.feedback, '')) <> '' then ': ' || btrim(review_submission.feedback) else '' end), t.community_id,
      jsonb_build_object('communityId', t.community_id, 'view', 'c:tasks', 'taskId', t.id), 'changes');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------
create function private.messages_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recent integer;
begin
  if tg_op = 'INSERT' then
    if new.channel_id is not null then
      select community_id into new.community_id from public.channels where id = new.channel_id;
    end if;
    -- rate limit: 15 messages in 10 seconds
    select count(*) into recent from (
      select 1 from public.messages where author_id = new.author_id and created_at > now() - interval '10 seconds' limit 15
    ) x;
    if recent >= 15 then raise exception 'Slow down a little.' using errcode = '54000'; end if;
    if btrim(new.text) = '' and jsonb_array_length(new.files) = 0 and new.sticker is null then
      raise exception 'Empty message.';
    end if;
    new.created_at := now();
  elsif new.text is distinct from old.text then
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger messages_before before insert or update on public.messages for each row execute function private.messages_before();

-- @mentions are stored as <@u:id>, <@r:roleId>, <@d:domainId> or <@all>; DMs always notify (once per 10 minutes per sender)
create function private.messages_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ch_name text; cname text; other uuid; who text;
begin
  if new.dm_a is not null then
    other := case when new.dm_a = new.author_id then new.dm_b else new.dm_a end;
    if not exists (select 1 from public.notifications n where n.user_id = other and n.actor_id = new.author_id and n.kind = 'dm'
                   and n.read_at is null and n.created_at > now() - interval '10 minutes') then
      select nickname into who from public.profiles where id = new.author_id;
      insert into public.notifications (user_id, kind, text, link, actor_id)
      values (other, 'dm', format('%s sent you a message', who), jsonb_build_object('view', 'friends', 'dm', new.author_id), new.author_id);
    end if;
    return null;
  end if;
  if position('<@' in new.text) = 0 then return null; end if;
  select c.name, ch.name into cname, ch_name from public.channels ch join public.communities c on c.id = ch.community_id where ch.id = new.channel_id;
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select m.user_id, 'mention', format('%s mentioned you in #%s', private.alias_of(new.community_id, new.author_id), ch_name), new.community_id,
         jsonb_build_object('communityId', new.community_id, 'view', 'c:chat', 'channelId', new.channel_id, 'messageId', new.id), new.author_id
  from public.memberships m
  where m.community_id = new.community_id and m.user_id <> new.author_id and (
    (new.text like '%<@all>%' and private.has_perm(new.community_id, 'post_announcements'))
    or new.text like '%<@u:' || m.user_id || '>%'
    or new.text like '%<@r:' || m.role_id || '>%'
    or exists (select 1 from unnest(m.domain_ids) d where new.text like '%<@d:' || d || '>%')
  )
  limit 500;
  return null;
end $$;
create trigger messages_notify after insert on public.messages for each row execute function private.messages_notify();

-- sender deletes their own message; people with moderate_chat delete anyone's and it is logged
create function public.delete_message(mid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); m public.messages;
begin
  select * into m from public.messages where id = mid for update;
  if m.id is null or m.deleted_at is not null then return; end if;
  if m.author_id <> me and not (m.community_id is not null and private.has_perm(m.community_id, 'moderate_chat')) then
    raise exception 'You cannot delete this message.';
  end if;
  update public.messages set text = '', files = '[]', sticker = null, deleted_at = now(), deleted_by = me where id = mid;
  delete from public.message_reactions where message_id = mid;
  if m.author_id <> me then perform private.log(m.community_id, 'delete_message', mid::text, jsonb_build_object('author', m.author_id)); end if;
end $$;

create function public.mark_chat_read(chat_key text) returns void
language sql security definer set search_path = '' as $$
  insert into public.chat_reads (user_id, key, last_read_at) values (auth.uid(), chat_key, now())
  on conflict (user_id, key) do update set last_read_at = now()
$$;

-- unread counts for every channel in my communities and my DMs, capped at 100 each so it stays cheap
create function public.unread_counts() returns table (key text, unread integer)
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as id),
  chans as (
    select ch.id::text as key, ch.id as channel_id, m.joined_at as since
    from public.memberships m join public.channels ch on ch.community_id = m.community_id and ch.kind = 'text'
    where m.user_id = (select id from me)
  )
  select c.key, (
    select count(*)::int from (
      select 1 from public.messages msg
      where msg.channel_id = c.channel_id and msg.author_id <> (select id from me) and msg.deleted_at is null
        and msg.created_at > coalesce((select r.last_read_at from public.chat_reads r where r.user_id = (select id from me) and r.key = c.key), c.since)
      limit 100
    ) x
  ) from chans c
  union all
  select 'dm:' || d.dm_a || ':' || d.dm_b, (
    select count(*)::int from (
      select 1 from public.messages msg
      where msg.dm_a = d.dm_a and msg.dm_b = d.dm_b and msg.author_id <> (select id from me) and msg.deleted_at is null
        and msg.created_at > coalesce((select r.last_read_at from public.chat_reads r where r.user_id = (select id from me) and r.key = 'dm:' || d.dm_a || ':' || d.dm_b), '-infinity')
      limit 100
    ) x
  )
  from (select distinct least(f.user_a, f.user_b) as dm_a, greatest(f.user_a, f.user_b) as dm_b
        from public.friendships f where (select id from me) in (f.user_a, f.user_b)) d
$$;

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
create function private.posts_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.pinned is distinct from old.pinned and not private.has_perm(old.community_id, 'pin_posts') then
    raise exception 'You cannot pin posts here.';
  end if;
  if new.text is distinct from old.text then
    if old.author_id <> auth.uid() then raise exception 'Only the author can edit a post.'; end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger posts_guard before update on public.posts for each row execute function private.posts_guard();

create function private.posts_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'announcement' then
    insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
    select m.user_id, 'announcement', format('New announcement in %s: %s', c.name, left(regexp_replace(new.text, '\s+', ' ', 'g'), 120)), new.community_id,
           jsonb_build_object('communityId', new.community_id, 'view', 'c:posts', 'postId', new.id), new.author_id
    from public.memberships m join public.communities c on c.id = m.community_id
    where m.community_id = new.community_id and m.user_id <> new.author_id;
  end if;
  return null;
end $$;
create trigger posts_notify after insert on public.posts for each row execute function private.posts_notify();

-- child rows inherit community_id from their post, so policies and realtime stay simple
create function private.post_child_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select community_id into new.community_id from public.posts where id = new.post_id;
  if new.community_id is null then raise exception 'Post not found.'; end if;
  return new;
end $$;
create trigger post_likes_fill before insert on public.post_likes for each row execute function private.post_child_fill();
create trigger post_comments_fill before insert on public.post_comments for each row execute function private.post_child_fill();
create trigger poll_votes_fill before insert on public.poll_votes for each row execute function private.post_child_fill();
create trigger post_reads_fill before insert on public.post_reads for each row execute function private.post_child_fill();

create function private.poll_vote_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.posts p, jsonb_array_elements(p.poll) o where p.id = new.post_id and o ->> 'id' = new.option_id) then
    raise exception 'That poll option does not exist.';
  end if;
  return new;
end $$;
create trigger poll_votes_check before insert or update on public.poll_votes for each row execute function private.poll_vote_check();

create function private.post_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d integer := case when tg_op = 'INSERT' then 1 else -1 end; pid uuid := coalesce(new.post_id, old.post_id);
begin
  if tg_table_name = 'post_likes' then update public.posts set like_count = greatest(like_count + d, 0) where id = pid;
  elsif tg_table_name = 'post_comments' then update public.posts set comment_count = greatest(comment_count + d, 0) where id = pid;
  elsif tg_table_name = 'post_reads' then update public.posts set read_count = greatest(read_count + d, 0) where id = pid;
  end if;
  return null;
end $$;
create trigger post_likes_count after insert or delete on public.post_likes for each row execute function private.post_counts();
create trigger post_comments_count after insert or delete on public.post_comments for each row execute function private.post_counts();
create trigger post_reads_count after insert or delete on public.post_reads for each row execute function private.post_counts();

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create function private.events_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.event_secrets (event_id) values (new.id);
  insert into public.event_rsvps (event_id, user_id, community_id) values (new.id, new.created_by, new.community_id) on conflict do nothing;
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select m.user_id, 'event', format('New event in %s: %s, %s', c.name, new.title, to_char(new.starts_at at time zone 'Asia/Kolkata', 'Dy DD Mon, HH12:MI AM')),
         new.community_id, jsonb_build_object('communityId', new.community_id, 'view', 'c:events', 'eventId', new.id), new.created_by
  from public.memberships m join public.communities c on c.id = m.community_id
  where m.community_id = new.community_id and m.user_id <> new.created_by;
  return null;
end $$;
create trigger events_after_insert after insert on public.events for each row execute function private.events_after_insert();

create function private.events_fill() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end $$;
create trigger events_fill before insert on public.events for each row execute function private.events_fill();

create function private.rsvp_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare e public.events;
begin
  select * into e from public.events where id = new.event_id for update;
  if e.id is null then raise exception 'Event not found.'; end if;
  new.community_id := e.community_id;
  if e.capacity is not null and e.going_count >= e.capacity then raise exception 'This event is full.'; end if;
  return new;
end $$;
create trigger event_rsvps_before before insert on public.event_rsvps for each row execute function private.rsvp_before();

create function private.rsvp_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.events set going_count = greatest(going_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
  where id = coalesce(new.event_id, old.event_id);
  return null;
end $$;
create trigger event_rsvps_count after insert or delete on public.event_rsvps for each row execute function private.rsvp_count();

-- members check themselves in with the code shown as a QR at the venue
create function public.check_in(event uuid, code text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); e public.events;
begin
  select * into e from public.events where id = event;
  if e.id is null or not private.is_member(e.community_id) then raise exception 'Event not found.'; end if;
  if not exists (select 1 from public.event_secrets s where s.event_id = event and s.checkin_code = upper(btrim(code))) then
    raise exception 'That check-in code is not right.';
  end if;
  if now() < e.starts_at - interval '2 hours' or now() > coalesce(e.ends_at, e.starts_at + interval '6 hours') + interval '2 hours' then
    raise exception 'Check-in is open from 2 hours before the event until 2 hours after it ends.';
  end if;
  insert into public.event_rsvps (event_id, user_id, community_id, attended_at) values (event, me, e.community_id, now())
  on conflict (event_id, user_id) do update set attended_at = coalesce(public.event_rsvps.attended_at, now());
end $$;

-- ---------------------------------------------------------------------------
-- Docs, memberships, misc fills
-- ---------------------------------------------------------------------------
create function private.docs_fill() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.uploaded_by := coalesce(auth.uid(), new.uploaded_by); new.size := coalesce(new.size, char_length(new.content)); end if;
  if new.kind = 'note' then new.size := char_length(new.content); end if;
  return new;
end $$;
create trigger docs_fill before insert or update on public.docs for each row execute function private.docs_fill();

create function private.member_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.communities set member_count = greatest(member_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
  where id = coalesce(new.community_id, old.community_id);
  return null;
end $$;
create trigger memberships_count after insert or delete on public.memberships for each row execute function private.member_count();

-- domain ids on a membership must belong to the same community
create function private.memberships_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.domain_ids := coalesce(array(select d.id from public.domains d where d.community_id = new.community_id and d.id = any (new.domain_ids)), '{}');
  new.alias := left(btrim(new.alias), 24);
  if new.alias = '' then new.alias := old.alias; end if;
  return new;
end $$;
create trigger memberships_guard before update on public.memberships for each row execute function private.memberships_guard();

-- ---------------------------------------------------------------------------
-- Friends
-- ---------------------------------------------------------------------------
create function private.friend_request_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recent integer;
begin
  select count(*) into recent from public.friend_requests where from_id = new.from_id and created_at > now() - interval '1 hour';
  if recent > 30 then raise exception 'Too many friend requests. Try again later.'; end if;
  -- they had already asked me: become friends straight away
  if exists (select 1 from public.friend_requests where from_id = new.to_id and to_id = new.from_id) then
    insert into public.friendships (user_a, user_b) values (least(new.from_id, new.to_id), greatest(new.from_id, new.to_id)) on conflict do nothing;
    delete from public.friend_requests where (from_id, to_id) in ((new.from_id, new.to_id), (new.to_id, new.from_id));
    return null;
  end if;
  perform private.notify(new.to_id, format('%s sent you a friend request', (select nickname from public.profiles where id = new.from_id)), null,
                         jsonb_build_object('view', 'friends'), 'friend_request');
  return null;
end $$;
create trigger friend_requests_after after insert on public.friend_requests for each row execute function private.friend_request_after();

create function public.accept_friend(request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.friend_requests;
begin
  select * into r from public.friend_requests where id = request and to_id = private.require_user();
  if r.id is null then raise exception 'That request is gone.'; end if;
  insert into public.friendships (user_a, user_b) values (least(r.from_id, r.to_id), greatest(r.from_id, r.to_id)) on conflict do nothing;
  delete from public.friend_requests where id = r.id;
  perform private.notify(r.from_id, format('%s accepted your friend request', (select nickname from public.profiles where id = r.to_id)), null,
                         jsonb_build_object('view', 'friends'), 'friend_accepted');
end $$;

-- ---------------------------------------------------------------------------
-- Home: everything a head or core member needs to act on, in one call
-- ---------------------------------------------------------------------------
create function public.head_inbox() returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select m.community_id, r.perms, c.name from public.memberships m
    join public.roles r on r.community_id = m.community_id and r.id = m.role_id
    join public.communities c on c.id = m.community_id
    where m.user_id = auth.uid()
  )
  select jsonb_build_object(
    'requests', coalesce((select jsonb_agg(x) from (
        select j.id, j.community_id, mi.name as community, j.user_id, p.nickname, j.created_at
        from mine mi join public.join_requests j on j.community_id = mi.community_id and j.status = 'pending'
        join public.profiles p on p.id = j.user_id
        where 'approve_members' = any (mi.perms) order by j.created_at limit 50) x), '[]'),
    'submissions', coalesce((select jsonb_agg(x) from (
        select s.id, s.task_id, t.title, s.community_id, mi.name as community, s.user_id, s.created_at
        from mine mi join public.submissions s on s.community_id = mi.community_id and s.status = 'pending'
        join public.tasks t on t.id = s.task_id
        where 'manage_tasks' = any (mi.perms) or t.created_by = auth.uid() order by s.created_at limit 50) x), '[]'),
    'overdue', coalesce((select jsonb_agg(x) from (
        select t.id, t.title, t.community_id, mi.name as community, t.due
        from mine mi join public.tasks t on t.community_id = mi.community_id and t.status <> 'done' and t.due < current_date
        where 'manage_tasks' = any (mi.perms) or t.created_by = auth.uid() order by t.due limit 50) x), '[]')
  )
$$;

-- ---------------------------------------------------------------------------
-- Your data (DPDP): export it, or delete your account
-- ---------------------------------------------------------------------------
create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'email', (select u.email from auth.users u where u.id = auth.uid()),
    'memberships', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('community', c.name, 'answers', a.answers))
                             from public.memberships m join public.communities c on c.id = m.community_id
                             left join public.member_answers a on a.community_id = m.community_id and a.user_id = m.user_id
                             where m.user_id = auth.uid()), '[]'),
    'join_requests', coalesce((select jsonb_agg(to_jsonb(j)) from public.join_requests j where j.user_id = auth.uid()), '[]'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'text', m.text, 'at', m.created_at, 'community_id', m.community_id))
                          from (select * from public.messages where author_id = auth.uid() and deleted_at is null order by created_at desc limit 5000) m), '[]'),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'text', p.text, 'at', p.created_at)) from public.posts p where p.author_id = auth.uid()), '[]'),
    'submissions', coalesce((select jsonb_agg(to_jsonb(s)) from public.submissions s where s.user_id = auth.uid()), '[]'),
    'awards', coalesce((select jsonb_agg(to_jsonb(a)) from public.awards a where a.user_id = auth.uid()), '[]')
  )
$$;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); sole text;
begin
  select c.name into sole from public.memberships m join public.communities c on c.id = m.community_id
  where m.user_id = me and m.role_id = 'head'
    and (select count(*) from public.memberships x where x.community_id = m.community_id and x.role_id = 'head') = 1
    and c.member_count > 1
  limit 1;
  if sole is not null then raise exception 'You are the only head of %. Hand it to someone first.', sole; end if;
  -- communities where you are the only member go with you
  delete from public.communities c where c.created_by = me and c.member_count <= 1;
  delete from auth.users where id = me;   -- cascades to the profile and everything that references it
end $$;

-- ---------------------------------------------------------------------------
-- Function rights: signed-in users only
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.people(uuid[]), public.find_person(text), public.create_community(jsonb), public.community_preview(uuid),
  public.preview_invite(text), public.join_community(uuid, text, jsonb, text), public.decide_request(uuid, boolean, text),
  public.create_invite(uuid, integer, integer), public.leave_community(uuid), public.remove_member(uuid, uuid),
  public.set_member_role(uuid, uuid, text), public.add_role(uuid, text, text, text), public.delete_role(uuid, text),
  public.add_folder(uuid, text), public.request_verification(uuid, text, text, text, text),
  public.review_verification(uuid, boolean, text), public.submit_task(uuid, text, jsonb),
  public.review_submission(uuid, boolean, text), public.delete_message(uuid), public.mark_chat_read(text),
  public.unread_counts(), public.check_in(uuid, text), public.accept_friend(uuid), public.head_inbox(),
  public.export_my_data(), public.delete_my_account()
to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
