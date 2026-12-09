-- dax: domain add-ons a club can switch on in Settings
--   code_review: a review queue for tech clubs (links to pull requests or repos, reviewers, verdicts)
--   portfolio:   a gallery of members' work for design, art and photo clubs (featured pieces are public)
--   setlists:    setlists for music clubs (songs in order, key, tempo, length, who plays)
-- Every member of the club can read an enabled add-on; writes follow the rules on each table.

alter table public.communities add column addons text[] not null default '{}'
  check (addons <@ array['code_review', 'portfolio', 'setlists']);
grant update (addons) on public.communities to authenticated;   -- row access still needs edit_community (existing policy)

create function private.addon_on(cid uuid, addon text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.communities c where c.id = cid and addon = any (c.addons))
$$;
create function private.can_moderate(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_head(cid) or private.has_perm(cid, 'manage_tasks')
$$;

-- ---------------------------------------------------------------------------
-- Code review queue
-- ---------------------------------------------------------------------------
create table public.code_reviews (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title         text not null check (char_length(title) between 3 and 120),
  url           text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 300),
  description   text not null default '' check (char_length(description) <= 2000),
  language      text not null default '' check (char_length(language) <= 30),
  task_id       uuid references public.tasks (id) on delete set null,
  reviewer_id   uuid references public.profiles (id) on delete set null,
  status        text not null default 'open' check (status in ('open', 'in_review', 'changes', 'approved', 'merged', 'closed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index code_reviews_queue_idx on public.code_reviews (community_id, status, created_at);

create table public.review_comments (
  id            uuid primary key default gen_random_uuid(),
  review_id     uuid not null references public.code_reviews (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  verdict       text not null default 'comment' check (verdict in ('comment', 'changes', 'approve')),
  body          text not null check (char_length(body) between 1 and 4000),
  created_at    timestamptz not null default now()
);
create index review_comments_review_idx on public.review_comments (review_id, created_at);

grant select, insert, delete on public.code_reviews to authenticated;
grant update (title, url, description, language, task_id) on public.code_reviews to authenticated;
grant select on public.review_comments to authenticated;
alter table public.code_reviews enable row level security;
alter table public.review_comments enable row level security;

create policy "members see the review queue" on public.code_reviews for select to authenticated
  using (private.is_member(community_id) and private.addon_on(community_id, 'code_review'));
create policy "members submit for review" on public.code_reviews for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(community_id) and private.addon_on(community_id, 'code_review')
              and status = 'open' and reviewer_id is null);
create policy "authors edit their request" on public.code_reviews for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "authors or moderators remove" on public.code_reviews for delete to authenticated
  using (author_id = (select auth.uid()) or private.can_moderate(community_id));
create policy "members read review comments" on public.review_comments for select to authenticated
  using (private.is_member(community_id) and private.addon_on(community_id, 'code_review'));

-- status and reviewer move only through these functions
create function public.claim_review(review uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.code_reviews;
begin
  perform private.require_user();
  select * into r from public.code_reviews where id = review for update;
  if r.id is null or not private.is_member(r.community_id) then raise exception 'Review not found.'; end if;
  if r.author_id = auth.uid() then raise exception 'Ask someone else to review your own code.'; end if;
  if r.status in ('merged', 'closed') then raise exception 'This review is finished.'; end if;
  if r.reviewer_id is not null and r.reviewer_id <> auth.uid() and not private.can_moderate(r.community_id) then
    raise exception 'Someone is already reviewing this.';
  end if;
  update public.code_reviews set reviewer_id = auth.uid(), status = case when status = 'open' then 'in_review' else status end, updated_at = now()
  where id = r.id;
  perform private.notify(r.author_id, format('%s is reviewing "%s"', private.alias_of(r.community_id, auth.uid()), r.title), r.community_id,
                         jsonb_build_object('communityId', r.community_id, 'view', 'c:reviews'), 'review');
end $$;

create function public.comment_review(review uuid, body text, verdict text default 'comment') returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.code_reviews; cid uuid;
begin
  perform private.require_user();
  select * into r from public.code_reviews where id = review for update;
  if r.id is null or not private.is_member(r.community_id) or not private.addon_on(r.community_id, 'code_review') then raise exception 'Review not found.'; end if;
  if verdict not in ('comment', 'changes', 'approve') then raise exception 'Unknown verdict.'; end if;
  if verdict <> 'comment' and r.author_id = auth.uid() then raise exception 'You can''t approve your own code.'; end if;
  if verdict <> 'comment' and r.status in ('merged', 'closed') then raise exception 'This review is finished.'; end if;
  insert into public.review_comments (review_id, community_id, verdict, body) values (r.id, r.community_id, verdict, left(btrim(body), 4000))
  returning id into cid;
  if verdict <> 'comment' then
    update public.code_reviews set status = case verdict when 'approve' then 'approved' else 'changes' end,
      reviewer_id = coalesce(reviewer_id, auth.uid()), updated_at = now() where id = r.id;
  elsif r.author_id = auth.uid() and r.status = 'changes' then
    -- the author answering after changes were asked puts it back in the queue
    update public.code_reviews set status = case when reviewer_id is null then 'open' else 'in_review' end, updated_at = now() where id = r.id;
  end if;
  perform private.notify(case when r.author_id = auth.uid() then r.reviewer_id else r.author_id end,
    format('%s %s "%s"', private.alias_of(r.community_id, auth.uid()),
           case verdict when 'approve' then 'approved' when 'changes' then 'asked for changes on' else 'commented on' end, r.title),
    r.community_id, jsonb_build_object('communityId', r.community_id, 'view', 'c:reviews'), 'review');
  return cid;
end $$;

-- the author marks it merged or closes it; moderators can close anything
create function public.finish_review(review uuid, outcome text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.code_reviews;
begin
  perform private.require_user();
  select * into r from public.code_reviews where id = review for update;
  if r.id is null or not (r.author_id = auth.uid() or private.can_moderate(r.community_id)) then raise exception 'Review not found.'; end if;
  if outcome not in ('merged', 'closed', 'open') then raise exception 'Unknown outcome.'; end if;
  if outcome = 'merged' and r.status <> 'approved' then raise exception 'Get an approval before marking it merged.'; end if;
  update public.code_reviews set status = outcome, reviewer_id = case when outcome = 'open' then null else reviewer_id end, updated_at = now()
  where id = r.id;
end $$;

-- ---------------------------------------------------------------------------
-- Portfolio gallery
-- ---------------------------------------------------------------------------
create table public.portfolio_items (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title         text not null check (char_length(title) between 1 and 80),
  caption       text not null default '' check (char_length(caption) <= 600),
  kind          text not null default 'photo' check (kind in ('photo', 'design', 'art', 'video', 'other')),
  image         text check (image is null or char_length(image) <= 300),     -- path in the "portfolio" bucket
  link          text check (link is null or (link ~ '^https://[^\s]+$' and char_length(link) <= 300)),
  tags          text[] not null default '{}' check (cardinality(tags) <= 8),
  featured      boolean not null default false,
  like_count    integer not null default 0,
  created_at    timestamptz not null default now(),
  check (image is not null or link is not null)
);
create index portfolio_items_club_idx on public.portfolio_items (community_id, created_at desc);
create index portfolio_items_featured_idx on public.portfolio_items (community_id) where featured;

create table public.portfolio_likes (
  item_id       uuid not null references public.portfolio_items (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  primary key (item_id, user_id)
);

grant select, insert, delete on public.portfolio_items to authenticated;
grant update (title, caption, kind, link, tags) on public.portfolio_items to authenticated;
grant select, insert, delete on public.portfolio_likes to authenticated;
alter table public.portfolio_items enable row level security;
alter table public.portfolio_likes enable row level security;

-- featured work is the club's shop window: anyone who can see the club sees it
create policy "members see the gallery, everyone sees featured" on public.portfolio_items for select to authenticated
  using (private.addon_on(community_id, 'portfolio')
         and (private.is_member(community_id) or (featured and private.can_see_community(community_id))));
create policy "members add their work" on public.portfolio_items for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(community_id) and private.addon_on(community_id, 'portfolio')
              and not featured and like_count = 0);
create policy "authors edit their work" on public.portfolio_items for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "authors or moderators remove work" on public.portfolio_items for delete to authenticated
  using (author_id = (select auth.uid()) or private.can_moderate(community_id));

create policy "members see likes" on public.portfolio_likes for select to authenticated
  using (exists (select 1 from public.portfolio_items i where i.id = item_id and private.is_member(i.community_id)));
create policy "members like" on public.portfolio_likes for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.portfolio_items i where i.id = item_id and private.is_member(i.community_id)));
create policy "members unlike" on public.portfolio_likes for delete to authenticated
  using (user_id = (select auth.uid()));

create function private.portfolio_like_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.portfolio_items set like_count = (select count(*) from public.portfolio_likes l where l.item_id = coalesce(new.item_id, old.item_id))
  where id = coalesce(new.item_id, old.item_id);
  return null;
end $$;
create trigger portfolio_likes_count after insert or delete on public.portfolio_likes
  for each row execute function private.portfolio_like_count();

create function public.feature_item(item uuid, on_off boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.portfolio_items;
begin
  perform private.require_user();
  select * into i from public.portfolio_items where id = item;
  if i.id is null or not private.can_moderate(i.community_id) then raise exception 'Only heads can feature work.'; end if;
  update public.portfolio_items set featured = on_off where id = i.id;
  if on_off then
    perform private.notify(i.author_id, format('Your "%s" is featured on the club''s gallery', i.title), i.community_id,
                           jsonb_build_object('communityId', i.community_id, 'view', 'c:gallery'), 'portfolio');
  end if;
end $$;

-- images: portfolio/<community_id>/<uuid>.<ext>; members read, featured ones readable by anyone signed in
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio', 'portfolio', false, 8388608, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
create policy "gallery images: members, or featured" on storage.objects for select to authenticated
  using (bucket_id = 'portfolio' and (private.is_member(private.uuid_or_null(split_part(name, '/', 1)))
         or exists (select 1 from public.portfolio_items i where i.image = name and i.featured)));
create policy "gallery images: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio' and owner_id = (select auth.uid())::text
              and private.is_member(private.uuid_or_null(split_part(name, '/', 1))));
create policy "gallery images: owners delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio' and owner_id = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Setlists
-- ---------------------------------------------------------------------------
create table public.setlists (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  event_id      uuid references public.events (id) on delete set null,
  title         text not null check (char_length(title) between 2 and 80),
  notes         text not null default '' check (char_length(notes) <= 1000),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index setlists_club_idx on public.setlists (community_id, created_at desc);

create table public.setlist_songs (
  id            uuid primary key default gen_random_uuid(),
  setlist_id    uuid not null references public.setlists (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  position      smallint not null check (position between 0 and 200),
  title         text not null check (char_length(title) between 1 and 100),
  artist        text not null default '' check (char_length(artist) <= 80),
  song_key      text not null default '' check (char_length(song_key) <= 12),
  bpm           smallint check (bpm is null or bpm between 20 and 300),
  seconds       smallint check (seconds is null or seconds between 10 and 3600),
  performers    uuid[] not null default '{}' check (cardinality(performers) <= 20),
  notes         text not null default '' check (char_length(notes) <= 300)
);
create index setlist_songs_order_idx on public.setlist_songs (setlist_id, position);

grant select, insert, update, delete on public.setlists, public.setlist_songs to authenticated;
alter table public.setlists enable row level security;
alter table public.setlist_songs enable row level security;

create function private.can_edit_setlists(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_head(cid) or private.has_perm(cid, 'manage_events')
$$;

create policy "members see setlists" on public.setlists for select to authenticated
  using (private.is_member(community_id) and private.addon_on(community_id, 'setlists'));
create policy "event managers write setlists" on public.setlists for all to authenticated
  using (private.can_edit_setlists(community_id) and private.addon_on(community_id, 'setlists'))
  with check (private.can_edit_setlists(community_id) and private.addon_on(community_id, 'setlists'));
create policy "members see songs" on public.setlist_songs for select to authenticated
  using (private.is_member(community_id) and private.addon_on(community_id, 'setlists'));
create policy "event managers write songs" on public.setlist_songs for all to authenticated
  using (private.can_edit_setlists(community_id)) with check (private.can_edit_setlists(community_id));

-- songs always carry their setlist's club
create function private.song_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select s.community_id into new.community_id from public.setlists s where s.id = new.setlist_id;
  if new.community_id is null then raise exception 'Setlist not found.'; end if;
  return new;
end $$;
create trigger setlist_songs_fill before insert or update of setlist_id on public.setlist_songs
  for each row execute function private.song_fill();

-- reorder a whole setlist in one call (ids in the new order)
create function public.reorder_setlist(setlist uuid, song_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.setlists;
begin
  perform private.require_user();
  select * into s from public.setlists where id = setlist;
  if s.id is null or not private.can_edit_setlists(s.community_id) then raise exception 'Setlist not found.'; end if;
  update public.setlist_songs x set position = o.n - 1
  from unnest(song_ids) with ordinality as o(id, n)
  where x.id = o.id and x.setlist_id = s.id;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.claim_review(uuid), public.comment_review(uuid, text, text), public.finish_review(uuid, text),
  public.feature_item(uuid, boolean), public.reorder_setlist(uuid, uuid[]) to authenticated;

-- faculty advisors keep their read-only view here too
create trigger code_reviews_advisor_ro before insert on public.code_reviews for each row execute function private.advisor_read_only();
create trigger review_comments_advisor_ro before insert on public.review_comments for each row execute function private.advisor_read_only();
create trigger portfolio_items_advisor_ro before insert on public.portfolio_items for each row execute function private.advisor_read_only();
