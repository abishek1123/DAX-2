-- dax: access rules
-- The project has "grant API access to new tables" turned off, so every grant is explicit here.
-- anon gets nothing: you must be signed in to use dax. authenticated gets table rights, and RLS decides rows.
-- Helpers are SECURITY DEFINER so policies don't recurse into each other's RLS, and they are STABLE so
-- Postgres evaluates them once per statement when wrapped in (select ...).

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function private.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.community_id = cid and m.user_id = (select auth.uid()))
$$;

create function private.has_perm(cid uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.roles r on r.community_id = m.community_id and r.id = m.role_id
    where m.community_id = cid and m.user_id = (select auth.uid()) and perm = any (r.perms)
  )
$$;

-- rank of a user in a community (0 = head), null when not a member
create function private.rank_of(cid uuid, who uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  select r.rank from public.memberships m
  join public.roles r on r.community_id = m.community_id and r.id = m.role_id
  where m.community_id = cid and m.user_id = who
$$;

create function private.is_head(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.rank_of(cid, (select auth.uid())) = 0, false)
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = (select auth.uid())), false)
$$;

create function private.can_see_community(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.communities c where c.id = cid and c.listed)
      or private.is_member(cid) or private.is_admin()
$$;

create function private.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f where f.user_a = least(a, b) and f.user_b = greatest(a, b))
$$;

-- can the signed-in user see this message? (club member, or one of the two people in a DM)
create function private.can_see_message(mid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.messages m
    where m.id = mid and (
      (m.community_id is not null and private.is_member(m.community_id))
      or (select auth.uid()) in (m.dm_a, m.dm_b)
    )
  )
$$;

-- real names follow the person's privacy setting; heads of a club they are in can always see it
create function private.can_see_name(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target = (select auth.uid())
    or exists (
      select 1 from public.profiles p where p.id = target and (
        p.privacy = 'everyone'
        or (p.privacy = 'friends' and private.are_friends(target, (select auth.uid())))
      )
    )
    or exists (
      select 1 from public.memberships them
      join public.memberships me on me.community_id = them.community_id and me.user_id = (select auth.uid())
      join public.roles r on r.community_id = me.community_id and r.id = me.role_id and r.rank = 0
      where them.user_id = target
    )
$$;

grant execute on all functions in schema private to authenticated;
revoke execute on all functions in schema private from anon, public;

-- ---------------------------------------------------------------------------
-- Grants. Writes that need rules beyond a row check go through RPCs (see 20261208000300_api.sql).
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;

grant select on
  public.profiles, public.friend_requests, public.friendships, public.communities, public.community_verifications,
  public.roles, public.domains, public.memberships, public.member_answers, public.join_requests, public.community_invites,
  public.channels, public.messages, public.message_reactions, public.chat_reads, public.tasks, public.task_assignees,
  public.task_comments, public.submissions, public.awards, public.posts, public.post_likes, public.post_comments,
  public.poll_votes, public.post_reads, public.events, public.event_secrets, public.event_rsvps, public.docs,
  public.notifications, public.audit_log, public.reports
to authenticated;

grant insert on
  public.friend_requests, public.domains, public.channels, public.messages, public.message_reactions, public.chat_reads,
  public.tasks, public.task_assignees, public.task_comments, public.posts, public.post_likes, public.post_comments,
  public.poll_votes, public.post_reads, public.events, public.event_rsvps, public.docs, public.reports
to authenticated;

grant delete on
  public.friend_requests, public.friendships, public.communities, public.join_requests, public.community_invites,
  public.domains, public.channels, public.message_reactions, public.tasks, public.task_assignees, public.task_comments,
  public.posts, public.post_likes, public.post_comments, public.poll_votes, public.events, public.event_rsvps,
  public.docs, public.notifications
to authenticated;

-- column-level update rights: anything not listed can only change through an RPC
grant update (name, nickname, hue, bio, interests, languages, privacy, onboarded, consent_at) on public.profiles to authenticated;
grant update (name, tagline, description, tags, color, join_policy, listed, email_domain, questions, avatar, wallpaper) on public.communities to authenticated;
grant update (name, color, perms) on public.roles to authenticated;
grant update (name, color, description) on public.domains to authenticated;
grant update (alias, domain_ids) on public.memberships to authenticated;
grant update (answers, updated_at) on public.member_answers to authenticated;
grant update (name, topic, heads_only, domain_id, position) on public.channels to authenticated;
grant update (text) on public.messages to authenticated;
grant update (last_read_at) on public.chat_reads to authenticated;
grant update (title, description, status, priority, due, labels, checklist, domain_id, points) on public.tasks to authenticated;
grant update (text) on public.task_comments to authenticated;
grant update (text, pinned) on public.posts to authenticated;
grant update (option_id) on public.poll_votes to authenticated;
grant update (acknowledged, read_at) on public.post_reads to authenticated;
grant update (title, description, starts_at, ends_at, place, capacity) on public.events to authenticated;
grant update (attended_at) on public.event_rsvps to authenticated;
grant update (name, folder, content, domain_id) on public.docs to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (resolved_at) on public.reports to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.communities enable row level security;
alter table public.community_verifications enable row level security;
alter table public.roles enable row level security;
alter table public.domains enable row level security;
alter table public.memberships enable row level security;
alter table public.member_answers enable row level security;
alter table public.join_requests enable row level security;
alter table public.community_invites enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.chat_reads enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.task_comments enable row level security;
alter table public.submissions enable row level security;
alter table public.awards enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.poll_votes enable row level security;
alter table public.post_reads enable row level security;
alter table public.events enable row level security;
alter table public.event_secrets enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.docs enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
alter table public.reports enable row level security;

-- profiles: your own row only. Other people are read through public.people() which hides real names.
create policy "own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "admins read profiles" on public.profiles for select to authenticated using ((select private.is_admin()));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- friends
create policy "see my friend requests" on public.friend_requests for select to authenticated
  using ((select auth.uid()) in (from_id, to_id));
create policy "send friend request" on public.friend_requests for insert to authenticated
  with check (from_id = (select auth.uid()) and not private.are_friends(from_id, to_id));
create policy "cancel or decline friend request" on public.friend_requests for delete to authenticated
  using ((select auth.uid()) in (from_id, to_id));
create policy "see my friends" on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy "unfriend" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (user_a, user_b));

-- communities
create policy "see listed or joined communities" on public.communities for select to authenticated
  using (listed or private.is_member(id) or (select private.is_admin()));
create policy "edit community" on public.communities for update to authenticated
  using (private.has_perm(id, 'edit_community')) with check (private.has_perm(id, 'edit_community'));
create policy "heads delete community" on public.communities for delete to authenticated
  using (private.is_head(id));

create policy "heads and dax team see verification" on public.community_verifications for select to authenticated
  using (private.is_head(community_id) or (select private.is_admin()));

-- roles, domains, channels: members read; permission holders change
create policy "members see roles" on public.roles for select to authenticated
  using (private.is_member(community_id) or (select private.is_admin()));
create policy "manage roles" on public.roles for update to authenticated
  using (not locked and private.has_perm(community_id, 'manage_roles'))
  with check (not locked and private.has_perm(community_id, 'manage_roles'));

create policy "members see domains" on public.domains for select to authenticated using (private.is_member(community_id));
create policy "manage domains" on public.domains for all to authenticated
  using (private.has_perm(community_id, 'manage_channels')) with check (private.has_perm(community_id, 'manage_channels'));

create policy "members see channels" on public.channels for select to authenticated using (private.is_member(community_id));
create policy "manage channels" on public.channels for all to authenticated
  using (private.has_perm(community_id, 'manage_channels')) with check (private.has_perm(community_id, 'manage_channels'));

-- memberships: fellow members see each other; you edit your own alias and domains
create policy "members see members" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.is_member(community_id));
create policy "edit my membership" on public.memberships for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "answers: me and approvers" on public.member_answers for select to authenticated
  using (user_id = (select auth.uid()) or private.has_perm(community_id, 'approve_members'));
create policy "edit my answers" on public.member_answers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "requests: me and approvers" on public.join_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.has_perm(community_id, 'approve_members'));
create policy "withdraw my request" on public.join_requests for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "approvers see invites" on public.community_invites for select to authenticated
  using (private.has_perm(community_id, 'approve_members'));
create policy "approvers revoke invites" on public.community_invites for delete to authenticated
  using (private.has_perm(community_id, 'approve_members'));

-- chat
create policy "see messages" on public.messages for select to authenticated
  using (
    (community_id is not null and private.is_member(community_id))
    or (select auth.uid()) in (dm_a, dm_b)
  );
create policy "send messages" on public.messages for insert to authenticated
  with check (
    author_id = (select auth.uid()) and deleted_at is null and (
      (channel_id is not null and private.is_member(community_id) and exists (
        select 1 from public.channels ch where ch.id = channel_id and ch.community_id = messages.community_id and ch.kind = 'text'
          and (not ch.heads_only or private.has_perm(ch.community_id, 'post_announcements'))
      ))
      or (dm_a is not null and (select auth.uid()) in (dm_a, dm_b) and private.are_friends(dm_a, dm_b))
    )
  );
create policy "edit own messages" on public.messages for update to authenticated
  using (author_id = (select auth.uid()) and deleted_at is null) with check (author_id = (select auth.uid()));

create policy "see reactions" on public.message_reactions for select to authenticated using (private.can_see_message(message_id));
create policy "react" on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_message(message_id));
create policy "unreact" on public.message_reactions for delete to authenticated using (user_id = (select auth.uid()));

create policy "my read markers" on public.chat_reads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- tasks
create policy "members see tasks" on public.tasks for select to authenticated using (private.is_member(community_id));
create policy "members create tasks" on public.tasks for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(community_id) and status in ('todo', 'doing'));
-- which fields each person may change is enforced by the tasks_guard trigger
create policy "update tasks" on public.tasks for update to authenticated
  using (
    created_by = (select auth.uid()) or private.has_perm(community_id, 'manage_tasks')
    or exists (select 1 from public.task_assignees a where a.task_id = id and a.user_id = (select auth.uid()))
  )
  with check (private.is_member(community_id));
create policy "delete tasks" on public.tasks for delete to authenticated
  using (created_by = (select auth.uid()) or private.has_perm(community_id, 'manage_tasks'));

create policy "members see assignees" on public.task_assignees for select to authenticated using (private.is_member(community_id));
create policy "assign" on public.task_assignees for insert to authenticated
  with check (
    private.is_member(community_id)
    and exists (select 1 from public.memberships m where m.community_id = task_assignees.community_id and m.user_id = task_assignees.user_id)
    and (
      private.has_perm(community_id, 'assign_tasks')
      -- anyone can take their own task
      or (user_id = (select auth.uid()) and exists (select 1 from public.tasks t where t.id = task_id and t.created_by = (select auth.uid())))
    )
  );
create policy "unassign" on public.task_assignees for delete to authenticated
  using (private.has_perm(community_id, 'assign_tasks'));

create policy "members see task comments" on public.task_comments for select to authenticated using (private.is_member(community_id));
create policy "comment on tasks" on public.task_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(community_id));
create policy "edit own task comments" on public.task_comments for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "delete task comments" on public.task_comments for delete to authenticated
  using (author_id = (select auth.uid()) or private.has_perm(community_id, 'manage_tasks'));

create policy "members see submissions" on public.submissions for select to authenticated using (private.is_member(community_id));
create policy "members see awards" on public.awards for select to authenticated
  using (user_id = (select auth.uid()) or private.is_member(community_id));

-- posts
create policy "members see posts" on public.posts for select to authenticated using (private.is_member(community_id));
create policy "write posts" on public.posts for insert to authenticated
  with check (
    author_id = (select auth.uid()) and private.is_member(community_id) and not pinned
    and (kind = 'post' or private.has_perm(community_id, 'post_announcements'))
  );
-- authors edit text, pinners pin; posts_guard keeps each to their own field
create policy "update posts" on public.posts for update to authenticated
  using (author_id = (select auth.uid()) or private.has_perm(community_id, 'pin_posts'))
  with check (private.is_member(community_id));
create policy "delete posts" on public.posts for delete to authenticated
  using (author_id = (select auth.uid()) or private.has_perm(community_id, 'pin_posts'));

create policy "members see likes" on public.post_likes for select to authenticated using (private.is_member(community_id));
create policy "like" on public.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(community_id));
create policy "unlike" on public.post_likes for delete to authenticated using (user_id = (select auth.uid()));

create policy "members see post comments" on public.post_comments for select to authenticated using (private.is_member(community_id));
create policy "comment on posts" on public.post_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(community_id));
create policy "delete post comments" on public.post_comments for delete to authenticated
  using (author_id = (select auth.uid()) or private.has_perm(community_id, 'pin_posts'));

create policy "members see votes" on public.poll_votes for select to authenticated using (private.is_member(community_id));
create policy "vote" on public.poll_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(community_id));
create policy "change vote" on public.poll_votes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "unvote" on public.poll_votes for delete to authenticated using (user_id = (select auth.uid()));

-- read receipts: you write yours; the author and announcers see who read
create policy "see read receipts" on public.post_reads for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_perm(community_id, 'post_announcements')
    or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );
create policy "mark read" on public.post_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(community_id));
create policy "acknowledge" on public.post_reads for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- events
create policy "members see events" on public.events for select to authenticated using (private.is_member(community_id));
create policy "manage events" on public.events for all to authenticated
  using (private.has_perm(community_id, 'manage_events'))
  with check (private.has_perm(community_id, 'manage_events'));
create policy "organisers see check-in code" on public.event_secrets for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and private.has_perm(e.community_id, 'manage_events')));

create policy "members see rsvps" on public.event_rsvps for select to authenticated using (private.is_member(community_id));
create policy "rsvp" on public.event_rsvps for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(community_id) and attended_at is null);
create policy "un-rsvp" on public.event_rsvps for delete to authenticated
  using (user_id = (select auth.uid()) or private.has_perm(community_id, 'manage_events'));
create policy "organisers mark attendance" on public.event_rsvps for update to authenticated
  using (private.has_perm(community_id, 'manage_events')) with check (private.has_perm(community_id, 'manage_events'));

-- documents
create policy "members see docs" on public.docs for select to authenticated using (private.is_member(community_id));
create policy "add docs" on public.docs for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and private.is_member(community_id));
create policy "edit docs" on public.docs for update to authenticated
  using (uploaded_by = (select auth.uid()) or private.has_perm(community_id, 'manage_docs'))
  with check (private.is_member(community_id));
create policy "delete docs" on public.docs for delete to authenticated
  using (uploaded_by = (select auth.uid()) or private.has_perm(community_id, 'manage_docs'));

-- notifications
create policy "my notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "read notifications" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "clear notifications" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

-- audit log: heads and the dax team
create policy "heads read audit log" on public.audit_log for select to authenticated
  using (private.is_head(community_id) or (select private.is_admin()));

-- reports
create policy "file a report" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and (community_id is null or private.is_member(community_id)));
create policy "see reports" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (community_id is not null and private.has_perm(community_id, 'moderate_chat')) or (select private.is_admin()));
create policy "resolve reports" on public.reports for update to authenticated
  using ((community_id is not null and private.has_perm(community_id, 'moderate_chat')) or (select private.is_admin()))
  with check (true);
