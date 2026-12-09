-- Minimal stand-ins for the parts of Supabase our migrations use, so the SQL can be tested on plain Postgres
-- (no Docker needed). Not a full Supabase: just roles, auth.uid(), auth.users, storage and realtime shells.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create extension if not exists pgcrypto;

create schema auth;
grant usage on schema auth to authenticated, anon;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to authenticated, anon;

create schema storage;
grant usage on schema storage to authenticated, anon;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;

create schema realtime;
grant usage on schema realtime to authenticated, anon;
create table realtime.messages (id bigserial primary key, topic text, extension text, payload jsonb);
alter table realtime.messages enable row level security;
grant select, insert on realtime.messages to authenticated;
grant usage on sequence realtime.messages_id_seq to authenticated;
create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
create function realtime.broadcast_changes(topic text, ev text, op text, tbl text, sch text, new record, old record)
  returns void language plpgsql as $$ begin end $$;
create function realtime.send(payload jsonb, ev text, topic text, private boolean) returns void language sql as $$ select $$;

-- test helper: act as a signed-in user (or nobody) for the rest of the transaction
create function public.test_login(who uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(who::text, ''), false);
  if who is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
create function public.test_logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;
grant execute on function public.test_login(uuid), public.test_logout() to public;
