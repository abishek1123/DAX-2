-- dax: real voice calls in voice rooms
-- Calls are peer to peer (WebRTC). Supabase Realtime carries only the setup messages and who is in the room,
-- on a private topic per room: call:<channel_id>. Audio never touches the server, except through the TURN relay
-- for people on strict networks (Cloudflare's free tier, credentials from the "turn" edge function).
-- Who can use a room: members of its club. Faculty advisors listen but don't start calls.

create function private.can_call(room_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  -- (named room_topic: channels has its own "topic" column)
  select exists (
    select 1 from public.channels c
    where room_topic like 'call:%' and c.id = private.uuid_or_null(substr(room_topic, 6)) and c.kind = 'voice'
      and private.is_member(c.community_id)
  )
$$;
grant execute on function private.can_call(text) to authenticated;

-- listening (presence of who is in the room, setup messages)
create or replace function private.can_listen(topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if topic = 'user:' || auth.uid()::text then return true; end if;
  if topic like 'community:%' then return private.is_member(private.uuid_or_null(substr(topic, 11))); end if;
  if topic like 'call:%' then return private.can_call(topic); end if;
  return false;
end $$;

-- sending setup messages and presence: only on call topics, only members
create policy "talk in call rooms" on realtime.messages for insert to authenticated
  with check ((select realtime.topic()) like 'call:%' and private.can_call((select realtime.topic()))
              and extension in ('broadcast', 'presence'));

-- a short log of calls for the room list ("last call 2 h ago") and the weekly digest; no audio, no transcript
create table public.call_log (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  channel_id    uuid not null references public.channels (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  joined_at     timestamptz not null default now(),
  left_at       timestamptz
);
create index call_log_room_idx on public.call_log (channel_id, joined_at desc);
create index call_log_open_idx on public.call_log (user_id) where left_at is null;
grant select on public.call_log to authenticated;
alter table public.call_log enable row level security;
create policy "members see call log" on public.call_log for select to authenticated using (private.is_member(community_id));

create function public.call_joined(room uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.channels; out_id uuid;
begin
  perform private.require_user();
  select * into c from public.channels where id = room and kind = 'voice';
  if c.id is null or not private.is_member(c.community_id) then raise exception 'Room not found.'; end if;
  -- one open row per person: joining a room closes any other they forgot to leave
  update public.call_log set left_at = now() where user_id = auth.uid() and left_at is null;
  insert into public.call_log (community_id, channel_id) values (c.community_id, c.id) returning id into out_id;
  return out_id;
end $$;

create function public.call_left(entry uuid) returns void
language sql security definer set search_path = '' as $$
  update public.call_log set left_at = now() where id = entry and user_id = auth.uid() and left_at is null
$$;

-- rows left open by a crashed tab are closed after 6 hours (run from cron with the other jobs)
create function public.close_stale_calls() returns integer
language sql security definer set search_path = '' as $$
  with x as (update public.call_log set left_at = joined_at + interval '6 hours'
             where left_at is null and joined_at < now() - interval '6 hours' returning 1)
  select count(*)::integer from x
$$;

revoke execute on function public.call_joined(uuid), public.call_left(uuid), public.close_stale_calls() from public, anon;
grant execute on function public.call_joined(uuid), public.call_left(uuid) to authenticated;
grant execute on function public.close_stale_calls() to service_role;
