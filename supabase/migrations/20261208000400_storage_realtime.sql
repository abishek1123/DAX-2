-- dax: file storage and live updates

-- ---------------------------------------------------------------------------
-- Storage
--   club-files  (private): <community_id>/<uuid>/<file name>   task hand-ins, chat files, documents
--                          dm/<a>_<b>/<uuid>/<file name>        files in direct messages
--   club-media  (public):  <community_id>/<uuid>.<ext>          club picture, wallpaper, post images
--   avatars are not stored: people get a colour (hue) instead.
-- 10 MB per file keeps the free 1 GB going a long way; the app also shrinks images before upload.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('club-files', 'club-files', false, 10485760, null),
  ('club-media', 'club-media', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.uuid_or_null(t text) returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- may the signed-in user read files under this path?
create function private.can_read_file(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare top text := split_part(path, '/', 1); pair text;
begin
  if top = 'dm' then
    pair := split_part(path, '/', 2);
    return auth.uid()::text in (split_part(pair, '_', 1), split_part(pair, '_', 2));
  end if;
  return private.is_member(private.uuid_or_null(top));
end $$;

create function private.can_write_file(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare top text := split_part(path, '/', 1); pair text;
begin
  if top = 'dm' then
    pair := split_part(path, '/', 2);
    return auth.uid()::text in (split_part(pair, '_', 1), split_part(pair, '_', 2))
       and private.are_friends(private.uuid_or_null(split_part(pair, '_', 1)), private.uuid_or_null(split_part(pair, '_', 2)));
  end if;
  return private.is_member(private.uuid_or_null(top));
end $$;

grant execute on function private.uuid_or_null(text), private.can_read_file(text), private.can_write_file(text) to authenticated;

create policy "members read club files" on storage.objects for select to authenticated
  using (bucket_id = 'club-files' and private.can_read_file(name));
create policy "members upload club files" on storage.objects for insert to authenticated
  with check (bucket_id = 'club-files' and owner_id = (select auth.uid())::text and private.can_write_file(name));
create policy "uploader or doc managers delete club files" on storage.objects for delete to authenticated
  using (bucket_id = 'club-files' and (owner_id = (select auth.uid())::text
         or private.has_perm(private.uuid_or_null(split_part(name, '/', 1)), 'manage_docs')));

-- club-media is public to read (images on posts and club cards); writing needs membership
create policy "members upload club media" on storage.objects for insert to authenticated
  with check (bucket_id = 'club-media' and owner_id = (select auth.uid())::text
              and private.is_member(private.uuid_or_null(split_part(name, '/', 1))));
create policy "uploader or editors delete club media" on storage.objects for delete to authenticated
  using (bucket_id = 'club-media' and (owner_id = (select auth.uid())::text
         or private.has_perm(private.uuid_or_null(split_part(name, '/', 1)), 'edit_community')));

-- ---------------------------------------------------------------------------
-- Realtime
-- Rows are pushed with database broadcast (realtime.broadcast_changes) on private topics:
--   community:<id>  everything inside one club, for its members
--   user:<id>       your notifications and your DMs
-- One subscription per open club instead of one per table keeps connections and messages low,
-- which matters on the free tier (200 concurrent connections, 2M messages a month).
-- ---------------------------------------------------------------------------
create function private.broadcast_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  cid text := j ->> 'community_id';
begin
  if tg_table_name = 'communities' then cid := j ->> 'id'; end if;
  if tg_table_name = 'messages' and cid is null then
    perform realtime.broadcast_changes('user:' || (j ->> 'dm_a'), tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
    perform realtime.broadcast_changes('user:' || (j ->> 'dm_b'), tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
    return null;
  end if;
  if tg_table_name = 'notifications' then
    perform realtime.broadcast_changes('user:' || (j ->> 'user_id'), tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
    return null;
  end if;
  if tg_table_name in ('join_requests', 'member_answers') then
    -- answers are private: tell the club that something changed, without the content
    perform realtime.send(jsonb_build_object('table', tg_table_name, 'id', j ->> 'id', 'user_id', j ->> 'user_id'), 'refresh', 'community:' || cid, true);
    if tg_table_name = 'join_requests' then
      perform realtime.broadcast_changes('user:' || (j ->> 'user_id'), tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
    end if;
    return null;
  end if;
  if cid is not null then
    perform realtime.broadcast_changes('community:' || cid, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'communities', 'roles', 'domains', 'channels', 'memberships', 'join_requests', 'messages',
    'tasks', 'task_assignees', 'task_comments', 'submissions', 'posts', 'post_comments', 'poll_votes', 'events',
    'event_rsvps', 'docs', 'notifications'
  ] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.broadcast_row()',
                   t || '_broadcast', t);
  end loop;
end $$;

-- reactions have no community_id: route them through their message
create function private.broadcast_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.messages;
begin
  select * into m from public.messages where id = case when tg_op = 'DELETE' then old.message_id else new.message_id end;
  if m.id is null then return null; end if;
  if m.community_id is not null then
    perform realtime.broadcast_changes('community:' || m.community_id, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  else
    perform realtime.broadcast_changes('user:' || m.dm_a, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
    perform realtime.broadcast_changes('user:' || m.dm_b, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  end if;
  return null;
end $$;
create trigger message_reactions_broadcast after insert or delete on public.message_reactions
  for each row execute function private.broadcast_reaction();

-- who may listen to which topic
create function private.can_listen(topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if topic = 'user:' || auth.uid()::text then return true; end if;
  if topic like 'community:%' then return private.is_member(private.uuid_or_null(substr(topic, 11))); end if;
  return false;
end $$;
grant execute on function private.can_listen(text) to authenticated;

create policy "listen to my topics" on realtime.messages for select to authenticated
  using (private.can_listen((select realtime.topic())));
