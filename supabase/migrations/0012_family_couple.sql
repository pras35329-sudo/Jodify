-- ============================================================================
-- 0012 — Family Mode (F7) consent flow + guardian suggestions
-- ============================================================================
-- Consent model:
--   1. The MEMBER creates an invite code (create_family_invite).
--   2. A GUARDIAN redeems it (redeem_family_invite) → an active family_link.
--   3. The guardian can *suggest* profiles; only the member likes/chats.
--   4. The member can revoke anytime (update family_links.status).
-- Guardians can never see chats — messages RLS only admits match participants.
--
-- Couple Mode (F16) reuses matches.is_couple + the couple_checkins table (0005/0007).
-- ============================================================================

-- --- family_invites ---------------------------------------------------------
create table public.family_invites (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.profiles (id) on delete cascade,
  code       text not null unique,
  used       boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.family_invites enable row level security;

create policy family_invites_owner on public.family_invites
  for all to authenticated
  using (member_id = (select auth.uid()))
  with check (member_id = (select auth.uid()));

-- Member creates an invite; returns the short code to share.
create or replace function public.create_family_invite()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me   uuid := auth.uid();
  code text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.family_invites (member_id, code) values (me, code);
  return code;
end;
$$;

-- Guardian redeems a code → creates/activates the link. Returns member id.
create or replace function public.redeem_family_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me    uuid := auth.uid();
  inv   public.family_invites%rowtype;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into inv from public.family_invites
   where code = upper(p_code) and used = false;
  if inv.id is null then raise exception 'Invalid or used invite code.'; end if;
  if inv.member_id = me then raise exception 'You cannot guide your own account.'; end if;

  insert into public.family_links (guardian_id, member_id, status)
  values (me, inv.member_id, 'active')
  on conflict (guardian_id, member_id) do update set status = 'active';

  update public.family_invites set used = true where id = inv.id;
  return inv.member_id;
end;
$$;

-- Is the current user an active guardian of p_member?
create or replace function public.is_guardian_of(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.family_links
    where guardian_id = auth.uid() and member_id = p_member and status = 'active'
  );
$$;

-- --- family_suggestions -----------------------------------------------------
create table public.family_suggestions (
  id           uuid primary key default gen_random_uuid(),
  guardian_id  uuid not null references public.profiles (id) on delete cascade,
  member_id    uuid not null references public.profiles (id) on delete cascade,
  candidate_id uuid not null references public.profiles (id) on delete cascade,
  note         text,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at   timestamptz not null default now(),
  unique (guardian_id, member_id, candidate_id)
);
create index family_suggestions_member_idx on public.family_suggestions (member_id);
alter table public.family_suggestions enable row level security;

-- Both parties can read; guardian creates (only for members they guide);
-- member updates status (accept/dismiss); guardian can withdraw.
create policy family_suggestions_select on public.family_suggestions
  for select to authenticated
  using ((select auth.uid()) in (guardian_id, member_id));

create policy family_suggestions_insert on public.family_suggestions
  for insert to authenticated
  with check (guardian_id = (select auth.uid()) and public.is_guardian_of(member_id));

create policy family_suggestions_member_update on public.family_suggestions
  for update to authenticated
  using (member_id = (select auth.uid()))
  with check (member_id = (select auth.uid()));

create policy family_suggestions_guardian_delete on public.family_suggestions
  for delete to authenticated
  using (guardian_id = (select auth.uid()));

grant execute on function public.create_family_invite() to authenticated;
grant execute on function public.redeem_family_invite(text) to authenticated;
grant execute on function public.is_guardian_of(uuid) to authenticated;
