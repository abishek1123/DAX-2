-- dax: club budget tracker
-- Budgets (per event, or general), with expense and income lines (sponsors, fees), receipts, member expense claims
-- and reimbursement, and faculty-advisor approval of the plan. Money is in rupees, stored as numeric(12,2).
-- Who sees what:
--   heads, people with manage_budget, and the faculty advisor: everything
--   any member: only the claims they filed themselves

alter table public.roles drop constraint roles_perms_check;
alter table public.roles add constraint roles_perms_check check (perms <@ array[
  'assign_tasks', 'manage_tasks', 'remove_members', 'approve_members', 'manage_roles', 'post_announcements',
  'pin_posts', 'moderate_chat', 'manage_channels', 'manage_docs', 'manage_events', 'start_calls', 'edit_community',
  'approve_events', 'approve_budgets', 'manage_budget']);

create function private.can_manage_budget(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_head(cid) or private.has_perm(cid, 'manage_budget')
$$;
create function private.can_see_budget(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_manage_budget(cid) or private.has_perm(cid, 'approve_budgets')
$$;

-- ---------------------------------------------------------------------------
-- Budgets
-- ---------------------------------------------------------------------------
create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  community_id  uuid not null references public.communities (id) on delete cascade,
  event_id      uuid references public.events (id) on delete set null,
  title         text not null check (char_length(title) between 2 and 80),
  planned       numeric(12, 2) not null default 0 check (planned >= 0 and planned <= 100000000),
  status        text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'rejected', 'closed')),
  note          text not null default '' check (char_length(note) <= 500),
  decision_note text not null default '' check (char_length(decision_note) <= 300),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index budgets_community_idx on public.budgets (community_id, created_at desc);

create table public.budget_lines (
  id            uuid primary key default gen_random_uuid(),
  budget_id     uuid not null references public.budgets (id) on delete cascade,
  community_id  uuid not null references public.communities (id) on delete cascade,
  kind          text not null check (kind in ('expense', 'sponsor', 'income')),
  category      text not null default 'Other' check (char_length(category) between 1 and 30),
  description   text not null check (char_length(description) between 1 and 200),
  party         text not null default '' check (char_length(party) <= 80),      -- vendor or sponsor name
  amount        numeric(12, 2) not null check (amount > 0 and amount <= 100000000),
  on_date       date not null default current_date,
  receipt       text,                                                          -- path in the budget-receipts bucket
  -- expense claims: a member paid out of pocket and wants it back
  paid_by       uuid references public.profiles (id) on delete set null,
  claim_status  text not null default 'none' check (claim_status in ('none', 'claimed', 'approved', 'rejected', 'reimbursed')),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index budget_lines_budget_idx on public.budget_lines (budget_id, on_date);
create index budget_lines_claims_idx on public.budget_lines (community_id, claim_status) where claim_status <> 'none';
create index budget_lines_payer_idx on public.budget_lines (paid_by) where paid_by is not null;

grant select, insert, delete on public.budgets, public.budget_lines to authenticated;
grant update (title, planned, note, event_id) on public.budgets to authenticated;
grant update (category, description, party, amount, on_date, receipt) on public.budget_lines to authenticated;
alter table public.budgets enable row level security;
alter table public.budget_lines enable row level security;

create policy "budget viewers see budgets" on public.budgets for select to authenticated
  using (private.can_see_budget(community_id));
create policy "managers write budgets" on public.budgets for insert to authenticated
  with check (private.can_manage_budget(community_id) and status = 'draft');
create policy "managers edit budgets" on public.budgets for update to authenticated
  using (private.can_manage_budget(community_id) and status in ('draft', 'rejected'))
  with check (private.can_manage_budget(community_id));
create policy "managers delete draft budgets" on public.budgets for delete to authenticated
  using (private.can_manage_budget(community_id) and status in ('draft', 'rejected'));

create policy "budget viewers see lines" on public.budget_lines for select to authenticated
  using (private.can_see_budget(community_id));
create policy "members see own claims" on public.budget_lines for select to authenticated
  using (paid_by = (select auth.uid()));
create policy "managers add lines" on public.budget_lines for insert to authenticated
  with check (private.can_manage_budget(community_id));
create policy "members file claims" on public.budget_lines for insert to authenticated
  with check (private.is_member(community_id) and kind = 'expense' and paid_by = (select auth.uid()) and claim_status = 'claimed');
create policy "managers edit lines" on public.budget_lines for update to authenticated
  using (private.can_manage_budget(community_id)) with check (private.can_manage_budget(community_id));
create policy "claimants fix pending claims" on public.budget_lines for update to authenticated
  using (paid_by = (select auth.uid()) and claim_status = 'claimed') with check (paid_by = (select auth.uid()) and claim_status = 'claimed');
create policy "managers or claimant delete lines" on public.budget_lines for delete to authenticated
  using (private.can_manage_budget(community_id) or (paid_by = (select auth.uid()) and claim_status = 'claimed'));

-- keep lines consistent with their budget; closed budgets are frozen
create function private.budget_lines_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
declare b public.budgets;
begin
  select * into b from public.budgets where id = new.budget_id;
  if b.id is null then raise exception 'Budget not found.'; end if;
  if b.status = 'closed' then raise exception 'This budget is closed.'; end if;
  new.community_id := b.community_id;
  if new.kind <> 'expense' then new.paid_by := null; new.claim_status := 'none'; end if;
  if tg_op = 'INSERT' and new.claim_status not in ('none', 'claimed') then new.claim_status := 'claimed'; end if;
  if tg_op = 'INSERT' and new.paid_by is not null and new.claim_status = 'none' then new.claim_status := 'claimed'; end if;
  return new;
end $$;
create trigger budget_lines_fill before insert or update on public.budget_lines for each row execute function private.budget_lines_fill();

-- claim_status only moves through review_claim(), and status only through submit/decide/close
create function private.budget_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('dax.budget_ok', true) = '1' then return new; end if;
  if tg_table_name = 'budgets' and (new.status, new.decided_by, new.decided_at, new.decision_note) is distinct from (old.status, old.decided_by, old.decided_at, old.decision_note) then
    raise exception 'Budget status changes through submit and approval.';
  end if;
  if tg_table_name = 'budget_lines' and (new.claim_status, new.paid_by) is distinct from (old.claim_status, old.paid_by) then
    raise exception 'Claims are reviewed with review_claim().';
  end if;
  return new;
end $$;
create trigger budgets_guard before update on public.budgets for each row execute function private.budget_guard();
create trigger budget_lines_guard before update on public.budget_lines for each row execute function private.budget_guard();

-- ---------------------------------------------------------------------------
-- Approval and claims
-- ---------------------------------------------------------------------------
create function public.submit_budget(budget uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.budgets; has_advisor boolean;
begin
  perform private.require_user();
  select * into b from public.budgets where id = budget for update;
  if b.id is null or not private.can_manage_budget(b.community_id) then raise exception 'You cannot submit this budget.'; end if;
  if b.status not in ('draft', 'rejected') then raise exception 'This budget was already submitted.'; end if;
  if b.planned <= 0 then raise exception 'Set the planned amount first.'; end if;
  select exists (select 1 from public.memberships m where m.community_id = b.community_id and m.role_id = 'advisor') into has_advisor;
  perform set_config('dax.budget_ok', '1', true);
  -- without an advisor there is nobody to approve: the head's submission stands as approved
  update public.budgets set status = case when has_advisor then 'submitted' else 'approved' end,
    decided_by = case when has_advisor then null else auth.uid() end, decided_at = case when has_advisor then null else now() end,
    decision_note = '' where id = budget;
  perform set_config('dax.budget_ok', '', true);
  if has_advisor then
    insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
    select m.user_id, 'approval_request', format('%s asks you to approve the budget "%s" (₹%s)', c.name, b.title, to_char(b.planned, 'FM99,99,99,990')),
           c.id, jsonb_build_object('view', 'advisor'), auth.uid()
    from public.memberships m join public.communities c on c.id = m.community_id
    where m.community_id = b.community_id and m.role_id = 'advisor';
  end if;
  perform private.log(b.community_id, 'submit_budget', b.id::text, jsonb_build_object('planned', b.planned));
end $$;

create function public.decide_budget(budget uuid, approve boolean, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); b public.budgets;
begin
  select * into b from public.budgets where id = budget for update;
  if b.id is null or not private.has_perm(b.community_id, 'approve_budgets') then raise exception 'Only the faculty advisor can approve budgets.'; end if;
  if b.status <> 'submitted' then raise exception 'This budget is not waiting for approval.'; end if;
  if not approve and btrim(coalesce(decide_budget.note, '')) = '' then raise exception 'Say why, so the club can fix it.'; end if;
  perform set_config('dax.budget_ok', '1', true);
  update public.budgets set status = case when approve then 'approved' else 'rejected' end, decided_by = me, decided_at = now(),
    decision_note = left(btrim(coalesce(decide_budget.note, '')), 300) where id = budget;
  perform set_config('dax.budget_ok', '', true);
  insert into public.notifications (user_id, kind, text, community_id, link, actor_id)
  select distinct u, case when approve then 'accepted' else 'changes' end,
         format('Budget "%s" was %s by your faculty advisor%s', b.title, case when approve then 'approved' else 'not approved' end,
                case when btrim(coalesce(decide_budget.note, '')) <> '' then ': ' || btrim(decide_budget.note) else '' end),
         b.community_id, jsonb_build_object('communityId', b.community_id, 'view', 'c:budget'), me
  from (select b.created_by u) x where u is not null;
  perform private.log(b.community_id, case when approve then 'approve_budget' else 'reject_budget' end, b.id::text);
end $$;

create function public.close_budget(budget uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.budgets;
begin
  perform private.require_user();
  select * into b from public.budgets where id = budget;
  if b.id is null or not private.can_manage_budget(b.community_id) then raise exception 'You cannot close this budget.'; end if;
  if exists (select 1 from public.budget_lines l where l.budget_id = budget and l.claim_status in ('claimed', 'approved')) then
    raise exception 'Settle the open expense claims first.';
  end if;
  perform set_config('dax.budget_ok', '1', true);
  update public.budgets set status = 'closed' where id = budget;
  perform set_config('dax.budget_ok', '', true);
end $$;

-- approve -> reimbursed, or reject a member's claim
create function public.review_claim(line uuid, decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.budget_lines; nxt text;
begin
  perform private.require_user();
  select * into l from public.budget_lines where id = line for update;
  if l.id is null or not private.can_manage_budget(l.community_id) then raise exception 'You cannot review this claim.'; end if;
  nxt := case
    when decision = 'approve' and l.claim_status = 'claimed' then 'approved'
    when decision = 'reject' and l.claim_status in ('claimed', 'approved') then 'rejected'
    when decision = 'reimbursed' and l.claim_status in ('claimed', 'approved') then 'reimbursed'
  end;
  if nxt is null then raise exception 'That claim can''t move to "%".', decision; end if;
  if l.paid_by = auth.uid() and decision <> 'reject' and not private.is_head(l.community_id) then
    raise exception 'Someone else has to approve your own claim.';
  end if;
  perform set_config('dax.budget_ok', '1', true);
  update public.budget_lines set claim_status = nxt where id = line;
  perform set_config('dax.budget_ok', '', true);
  perform private.notify(l.paid_by, format('Your claim "%s" (₹%s) was %s', l.description, to_char(l.amount, 'FM99,99,99,990.00'),
                         case nxt when 'approved' then 'approved' when 'rejected' then 'not approved' else 'paid back' end),
                         l.community_id, jsonb_build_object('communityId', l.community_id, 'view', 'c:budget'),
                         case nxt when 'rejected' then 'changes' else 'accepted' end);
end $$;

-- members filing a claim pick a budget by title; they see nothing else about budgets
create function public.budget_titles(cid uuid) returns table (id uuid, title text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.title from public.budgets b
  where b.community_id = cid and private.is_member(cid) and b.status in ('draft', 'submitted', 'approved')
  order by b.created_at desc limit 100
$$;

-- totals per budget plus club totals, for people who can see budgets
create function public.budget_summary(cid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (
    select bu.*,
      coalesce((select sum(l.amount) from public.budget_lines l where l.budget_id = bu.id and l.kind = 'expense' and l.claim_status <> 'rejected'), 0) spent,
      coalesce((select sum(l.amount) from public.budget_lines l where l.budget_id = bu.id and l.kind = 'sponsor'), 0) sponsors,
      coalesce((select sum(l.amount) from public.budget_lines l where l.budget_id = bu.id and l.kind = 'income'), 0) income,
      coalesce((select sum(l.amount) from public.budget_lines l where l.budget_id = bu.id and l.claim_status in ('claimed', 'approved')), 0) owed
    from public.budgets bu where bu.community_id = cid
  )
  select case when not private.can_see_budget(cid) then null else jsonb_build_object(
    'budgets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'status', status, 'planned', planned, 'spent', spent,
                 'sponsors', sponsors, 'income', income, 'owed', owed, 'balance', sponsors + income - spent,
                 'over', status in ('approved', 'closed') and spent > planned, 'event_id', event_id) order by created_at desc) from b), '[]'),
    'totals', (select jsonb_build_object('planned', coalesce(sum(planned), 0), 'spent', coalesce(sum(spent), 0),
                 'raised', coalesce(sum(sponsors + income), 0), 'owed', coalesce(sum(owed), 0)) from b where status <> 'rejected')
  ) end
$$;

-- ---------------------------------------------------------------------------
-- Receipts: a private bucket, readable by budget viewers and the person who uploaded
--   budget-receipts/<community_id>/<uuid>.<ext>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('budget-receipts', 'budget-receipts', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy "budget viewers read receipts" on storage.objects for select to authenticated
  using (bucket_id = 'budget-receipts' and (owner_id = (select auth.uid())::text
         or private.can_see_budget(private.uuid_or_null(split_part(name, '/', 1)))));
create policy "members upload receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'budget-receipts' and owner_id = (select auth.uid())::text
              and private.is_member(private.uuid_or_null(split_part(name, '/', 1))));

revoke execute on function public.submit_budget(uuid), public.decide_budget(uuid, boolean, text), public.close_budget(uuid),
  public.review_claim(uuid, text), public.budget_summary(uuid), public.budget_titles(uuid) from public, anon;
grant execute on function public.submit_budget(uuid), public.decide_budget(uuid, boolean, text), public.close_budget(uuid),
  public.review_claim(uuid, text), public.budget_summary(uuid), public.budget_titles(uuid) to authenticated;
grant execute on function private.can_manage_budget(uuid), private.can_see_budget(uuid) to authenticated;

-- the advisor's inbox also lists budgets waiting for them
create or replace function public.advisor_inbox() returns jsonb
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
              where e.approval = 'pending'), '[]'),
    'budgets', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'community_id', b.community_id, 'club', c.name, 'title', b.title,
                          'planned', b.planned, 'note', b.note, 'by', private.alias_of(b.community_id, b.created_by),
                          'lines', (select coalesce(jsonb_agg(jsonb_build_object('kind', l.kind, 'category', l.category, 'description', l.description,
                                       'amount', l.amount, 'party', l.party) order by l.kind, l.amount desc), '[]')
                                    from public.budget_lines l where l.budget_id = b.id)) order by b.created_at)
              from public.budgets b join public.communities c on c.id = b.community_id
              join public.memberships m on m.community_id = b.community_id and m.user_id = auth.uid() and m.role_id = 'advisor'
              where b.status = 'submitted'), '[]')
  )
$$;
