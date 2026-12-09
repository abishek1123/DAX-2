-- dax: core schema
-- Every table lives in public and is protected by row level security (see 20261208000200_rls.sql).
-- Helper functions that RLS calls live in the private schema, which the Data API does not expose.
-- Ids are uuids so the client can create them up front (optimistic updates) and the server can scale out.

create schema if not exists private;
grant usage on schema private to authenticated, anon;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  nickname    text not null check (nickname ~ '^[A-Za-z0-9_.]{3,20}$'),
  hue         smallint not null default 200 check (hue between 0 and 359),
  bio         text not null default '' check (char_length(bio) <= 300),
  interests   text[] not null default '{}' check (cardinality(interests) <= 30),
  languages   text[] not null default '{}' check (cardinality(languages) <= 15),
  privacy     text not null default 'friends' check (privacy in ('heads', 'friends', 'everyone')),
  is_admin    boolean not null default false,   -- dax team (reviews club verification). Never writable by users.
  onboarded   boolean not null default false,
  consent_at  timestamptz,                      -- accepted the privacy notice (DPDP)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index profiles_nickname_key on public.profiles (lower(nickname));

create table public.friend_requests (
  id          uuid primary key default gen_random_uuid(),
  from_id     uuid not null references public.profiles (id) on delete cascade,
  to_id       uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (from_id <> to_id),
  unique (from_id, to_id)
);
create index friend_requests_to_idx on public.friend_requests (to_id);

-- one row per pair, smaller id first
create table public.friendships (
  user_a      uuid not null references public.profiles (id) on delete cascade,
  user_b      uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_b_idx on public.friendships (user_b);

-- ---------------------------------------------------------------------------
-- Communities (clubs and hangouts)
-- ---------------------------------------------------------------------------
create table public.communities (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 2 and 60),
  kind            text not null default 'club' check (kind in ('club', 'hangout')),
  tagline         text not null default '' check (char_length(tagline) <= 120),
  description     text not null default '' check (char_length(description) <= 2000),
  tags            text[] not null default '{}' check (cardinality(tags) <= 12),
  color           text not null default '#4f8cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  join_policy     text not null default 'approval' check (join_policy in ('open', 'approval')),
  listed          boolean not null default true,      -- shows in Discover
  email_domain    text check (email_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'), -- e.g. vitstudent.ac.in: joiners need a confirmed email there
  questions       jsonb not null default '[]' check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 30),
  folders         text[] not null default '{General}' check (cardinality(folders) <= 50),
  avatar          text,      -- storage path in the public "club-media" bucket
  wallpaper       text,      -- 'p:<preset>' or a storage path in "club-media"
  verify_status   text not null default 'none' check (verify_status in ('none', 'pending', 'verified', 'rejected')),
  verify_institution text not null default '',
  member_count    integer not null default 0,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index communities_listed_idx on public.communities (listed, member_count desc) where listed;
create index communities_tags_idx on public.communities using gin (tags);
create index communities_name_trgm_idx on public.communities (lower(name) text_pattern_ops);

-- private details of a verification request: heads and the dax team only
create table public.community_verifications (
  community_id    uuid primary key references public.communities (id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  institution     text not null check (char_length(institution) between 3 and 80),
  official_name   text not null check (char_length(official_name) between 3 and 80),
  contact         text not null default '' check (char_length(contact) <= 80),
  note            text not null default '' check (char_length(note) <= 300),
  reason          text not null default '' check (char_length(reason) <= 300),
  requested_by    uuid references public.profiles (id) on delete set null,
  requested_at    timestamptz not null default now(),
  reviewed_by     uuid references public.profiles (id) on delete set null,
  reviewed_at     timestamptz
);
create index community_verifications_pending_idx on public.community_verifications (requested_at) where status = 'pending';

create table public.roles (
  community_id  uuid not null references public.communities (id) on delete cascade,
  id            text not null check (id ~ '^[a-z0-9_-]{1,40}$'),
  name          text not null check (char_length(name) between 1 and 24),
  color         text not null default '#9aa4b2' check (color ~ '^#[0-9a-fA-F]{6}$'),
  rank          smallint not null check (rank between 0 and 50),   -- 0 = head
  perms         text[] not null default '{}' check (perms <@ array[
                  'assign_tasks', 'manage_tasks', 'remove_members', 'approve_members', 'manage_roles', 'post_announcements',
                  'pin_posts', 'moderate_chat', 'manage_channels', 'manage_docs', 'manage_events', 'start_calls', 'edit_community']),
  locked        boolean not null default false,
  primary key (community_id, id)
);

create table public.domains (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 24),
  color         text not null default '#4f8cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  description   text not null default '' check (char_length(description) <= 120),
  created_at    timestamptz not null default now()
);
create unique index domains_name_key on public.domains (community_id, lower(name));

create table public.memberships (
  community_id  uuid not null references public.communities (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role_id       text not null,
  alias         text not null check (char_length(alias) between 1 and 24),
  domain_ids    uuid[] not null default '{}',
  points        integer not null default 0,
  joined_at     timestamptz not null default now(),
  primary key (community_id, user_id),
  foreign key (community_id, role_id) references public.roles (community_id, id) on update cascade
);
create index memberships_user_idx on public.memberships (user_id);
create index memberships_role_idx on public.memberships (community_id, role_id);
create index memberships_points_idx on public.memberships (community_id, points desc);

-- a member's answers to the club's join questions: only the member and people who approve members can read them
create table public.member_answers (
  community_id  uuid not null,
  user_id       uuid not null,
  answers       jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  updated_at    timestamptz not null default now(),
  primary key (community_id, user_id),
  foreign key (community_id, user_id) references public.memberships (community_id, user_id) on delete cascade
);

create table public.join_requests (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  note          text not null default '' check (char_length(note) <= 300),
  answers       jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  status        text not null default 'pending' check (status in ('pending', 'declined')),
  reason        text not null default '' check (char_length(reason) <= 300),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
create unique index join_requests_one_open on public.join_requests (community_id, user_id);
create index join_requests_pending_idx on public.join_requests (community_id, created_at) where status = 'pending';
create index join_requests_user_idx on public.join_requests (user_id);

-- invite codes skip approval, so only people who approve members can see or make them, and they expire
create table public.community_invites (
  code          text primary key check (code ~ '^[A-Z2-9]{8}$'),
  community_id  uuid not null references public.communities (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  expires_at    timestamptz not null default now() + interval '7 days',
  max_uses      integer check (max_uses is null or max_uses between 1 and 1000),
  uses          integer not null default 0,
  created_at    timestamptz not null default now()
);
create index community_invites_community_idx on public.community_invites (community_id);

create table public.channels (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 30),
  kind          text not null default 'text' check (kind in ('text', 'voice')),
  topic         text not null default '' check (char_length(topic) <= 120),
  heads_only    boolean not null default false,
  domain_id     uuid references public.domains (id) on delete set null,
  position      integer not null default 0,
  created_at    timestamptz not null default now()
);
create index channels_community_idx on public.channels (community_id, position);

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------
-- A message is either in a club channel (community_id + channel_id) or a DM (dm_a < dm_b).
create table public.messages (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid references public.communities (id) on delete cascade,
  channel_id    uuid references public.channels (id) on delete cascade,
  dm_a          uuid references public.profiles (id) on delete cascade,
  dm_b          uuid references public.profiles (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  text          text not null default '' check (char_length(text) <= 2000),
  files         jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 6),
  sticker       text check (char_length(sticker) <= 40),
  reply_to      uuid references public.messages (id) on delete set null,
  edited_at     timestamptz,
  deleted_at    timestamptz,
  deleted_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (
    (channel_id is not null and community_id is not null and dm_a is null and dm_b is null)
    or (channel_id is null and community_id is null and dm_a is not null and dm_b is not null and dm_a < dm_b)
  )
);
create index messages_channel_idx on public.messages (channel_id, created_at desc, id desc) where channel_id is not null;
create index messages_dm_idx on public.messages (dm_a, dm_b, created_at desc, id desc) where dm_a is not null;
create index messages_dm_b_idx on public.messages (dm_b, created_at desc) where dm_b is not null;
create index messages_author_recent_idx on public.messages (author_id, created_at desc);

create table public.message_reactions (
  message_id  uuid not null references public.messages (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  emoji       text not null check (char_length(emoji) between 1 and 16),
  created_at  timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

-- last time each person read a channel or DM, for unread counts. key = channel uuid or 'dm:<a>:<b>'
create table public.chat_reads (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  key           text not null check (char_length(key) <= 90),
  last_read_at  timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------------------------------------------------------------------------
-- Tasks, submissions and points
-- ---------------------------------------------------------------------------
create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 140),
  description   text not null default '' check (char_length(description) <= 4000),
  status        text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  priority      text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  created_by    uuid references public.profiles (id) on delete set null,
  due           date,
  labels        text[] not null default '{}' check (cardinality(labels) <= 10),
  checklist     jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 50),
  domain_id     uuid references public.domains (id) on delete set null,
  points        integer not null default 20 check (points between 0 and 500),
  done_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index tasks_community_idx on public.tasks (community_id, status, created_at desc);
create index tasks_due_idx on public.tasks (community_id, due) where status <> 'done' and due is not null;

create table public.task_assignees (
  task_id       uuid not null references public.tasks (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index task_assignees_user_idx on public.task_assignees (user_id, community_id);

create table public.task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  text        text not null check (char_length(text) between 1 and 2000),
  edited_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.submissions (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references public.tasks (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  note          text not null default '' check (char_length(note) <= 2000),
  files         jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 6),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'changes')),
  feedback      text not null default '' check (char_length(feedback) <= 1000),
  reviewed_by   uuid references public.profiles (id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index submissions_task_idx on public.submissions (task_id, created_at);
create index submissions_pending_idx on public.submissions (community_id, created_at) where status = 'pending';

-- awards are derived from task state by a trigger (never written by clients)
create table public.awards (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references public.tasks (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  points        integer not null,
  created_at    timestamptz not null default now(),
  unique (task_id, user_id)
);
create index awards_user_idx on public.awards (user_id, community_id);

-- ---------------------------------------------------------------------------
-- Posts and announcements
-- ---------------------------------------------------------------------------
create table public.posts (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  kind          text not null default 'post' check (kind in ('post', 'announcement')),
  text          text not null default '' check (char_length(text) <= 5000),
  images        jsonb not null default '[]' check (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 4),
  poll          jsonb check (poll is null or jsonb_typeof(poll) = 'array'),   -- [{id, text}]
  pinned        boolean not null default false,
  like_count    integer not null default 0,
  comment_count integer not null default 0,
  read_count    integer not null default 0,
  edited_at     timestamptz,
  created_at    timestamptz not null default now()
);
create index posts_feed_idx on public.posts (community_id, created_at desc, id desc);
create index posts_pinned_idx on public.posts (community_id) where pinned;

create table public.post_likes (
  community_id uuid not null references public.communities (id) on delete cascade,
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  text        text not null check (char_length(text) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);

create table public.poll_votes (
  community_id uuid not null references public.communities (id) on delete cascade,
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  option_id   text not null,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- read receipts for announcements; acknowledged = tapped "Got it"
create table public.post_reads (
  community_id uuid not null references public.communities (id) on delete cascade,
  post_id       uuid not null references public.posts (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  read_at       timestamptz not null default now(),
  acknowledged  boolean not null default false,
  primary key (post_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Events, RSVPs and attendance
-- ---------------------------------------------------------------------------
create table public.events (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 120),
  description   text not null default '' check (char_length(description) <= 2000),
  starts_at     timestamptz not null,
  ends_at       timestamptz,
  place         text not null default '' check (char_length(place) <= 120),
  capacity      integer check (capacity is null or capacity between 1 and 100000),
  going_count   integer not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index events_community_idx on public.events (community_id, starts_at);

-- the check-in code is shown as a QR by organisers; kept apart so plain members can't read it
create table public.event_secrets (
  event_id      uuid primary key references public.events (id) on delete cascade,
  checkin_code  text not null default upper(substr(md5(gen_random_uuid()::text), 1, 8))
);

create table public.event_rsvps (
  event_id      uuid not null references public.events (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  attended_at   timestamptz,
  created_at    timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_rsvps_user_idx on public.event_rsvps (user_id);

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------
create table public.docs (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  folder        text not null default 'General' check (char_length(folder) <= 30),
  kind          text not null check (kind in ('note', 'file', 'link')),
  mime          text not null default '' check (char_length(mime) <= 120),
  size          integer not null default 0 check (size between 0 and 10485760),
  content       text not null default '' check (char_length(content) <= 100000), -- note text or link URL
  path          text,                                                            -- storage path for files
  uploaded_by   uuid references public.profiles (id) on delete set null,
  domain_id     uuid references public.domains (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index docs_community_idx on public.docs (community_id, folder, updated_at desc);

-- ---------------------------------------------------------------------------
-- Notifications and audit
-- ---------------------------------------------------------------------------
create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null default 'info',
  text          text not null check (char_length(text) <= 300),
  community_id  uuid references public.communities (id) on delete cascade,
  link          jsonb not null default '{}',
  actor_id      uuid references public.profiles (id) on delete set null,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.audit_log (
  id            bigint generated always as identity primary key,
  community_id  uuid references public.communities (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  action        text not null,
  target_id     text,
  detail        jsonb not null default '{}',
  created_at    timestamptz not null default now()
);
create index audit_log_community_idx on public.audit_log (community_id, created_at desc);

-- reports from members, read by heads (club content) and the dax team (everything)
create table public.reports (
  id            uuid primary key default gen_random_uuid(),
  reporter_id   uuid not null references public.profiles (id) on delete cascade,
  community_id  uuid references public.communities (id) on delete cascade,
  target_kind   text not null check (target_kind in ('message', 'post', 'user', 'community')),
  target_id     uuid not null,
  reason        text not null check (char_length(reason) between 3 and 500),
  resolved_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index reports_open_idx on public.reports (community_id, created_at) where resolved_at is null;

-- ---------------------------------------------------------------------------
-- updated_at bookkeeping
-- ---------------------------------------------------------------------------
create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger communities_touch before update on public.communities for each row execute function private.touch_updated_at();
create trigger tasks_touch before update on public.tasks for each row execute function private.touch_updated_at();
create trigger docs_touch before update on public.docs for each row execute function private.touch_updated_at();
