-- Every signed-in account must have a profile row. Accounts created before the
-- schema existed (or by anything that skipped the trigger) get one here, and the
-- app calls ensure_profile() on sign-in so a missing row heals itself.

create or replace function private.create_profile(uid uuid, email text, meta jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(meta, '{}');
  nick text := regexp_replace(coalesce(m ->> 'nickname', split_part(email, '@', 1), 'user'), '[^A-Za-z0-9_.]', '', 'g');
  nm text := left(btrim(coalesce(m ->> 'name', m ->> 'full_name', split_part(email, '@', 1), 'New member')), 60);
begin
  nick := left(nick, 14);
  if char_length(nick) < 3 then nick := nick || 'user'; end if;
  while exists (select 1 from public.profiles p where lower(p.nickname) = lower(nick)) loop
    nick := left(nick, 14) || (floor(random() * 90000) + 10000)::int::text;
  end loop;
  insert into public.profiles (id, name, nickname, hue, consent_at)
  values (uid, coalesce(nullif(nm, ''), 'New member'), nick, floor(random() * 360)::int,
          case when (m ->> 'consent') = 'true' then now() end)
  on conflict (id) do nothing;
end $$;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.create_profile(new.id, new.email, new.raw_user_meta_data);
  return new;
end $$;

create or replace function public.ensure_profile() returns void
language plpgsql security definer set search_path = '' as $$
declare u record;
begin
  select id, email, raw_user_meta_data into u from auth.users where id = auth.uid();
  if u.id is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  perform private.create_profile(u.id, u.email, u.raw_user_meta_data);
end $$;

revoke execute on function private.create_profile(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;

-- backfill accounts that signed up before this existed
select private.create_profile(u.id, u.email, u.raw_user_meta_data)
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);
