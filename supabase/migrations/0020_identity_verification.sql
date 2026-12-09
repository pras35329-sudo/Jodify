-- ============================================================================
-- 0020 — Phase 17: Aadhaar verification, sanctions & admin audit
-- ============================================================================
-- Adds:
--   * aadhaar_checks       — one row per verification attempt. Extracted Aadhaar
--                            details live here and are PURGED after 24 h by the
--                            ML service; only the result + fail reason survive.
--   * aadhaar_identities   — one-way HMAC fingerprint ↔ account. Stops one Aadhaar
--                            verifying two accounts; the raw data can't be recovered.
--   * user_sanctions       — temporary (pending admin review) / permanent bans.
--   * identity_blocklist    — fingerprints of permanently-banned people.
--   * admin_audit_log      — append-only record of every admin action.
--   * profiles.aadhaar_verified — set by trigger / service role only.
-- Gating: chat (and later calls) require BOTH users verified and un-sanctioned.
-- ============================================================================

-- --- Enums ------------------------------------------------------------------
do $$ begin
  create type sanction_kind as enum ('temporary_pending_review', 'permanent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type sanction_source as enum ('ai_call', 'report', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type sanction_status as enum ('active', 'overturned', 'made_permanent', 'lifted');
exception when duplicate_object then null; end $$;

do $$ begin
  create type aadhaar_check_status as enum ('verified', 'rejected');
exception when duplicate_object then null; end $$;

-- --- profiles: verification flag (server/trigger-set only) -------------------
alter table public.profiles add column if not exists aadhaar_verified boolean not null default false;
alter table public.profiles add column if not exists aadhaar_verified_at timestamptz;

-- --- aadhaar_checks ---------------------------------------------------------
create table if not exists public.aadhaar_checks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  status          aadhaar_check_status not null,
  fail_reason     text,                      -- e.g. 'bad_qr','signature','face','dob','underage','reused','banned'
  -- individual check results (kept; not sensitive on their own)
  signature_valid boolean,
  name_score      numeric(5,2),
  dob_match       boolean,
  face_distance   numeric(6,4),
  liveness_ok     boolean,
  -- SENSITIVE — deleted by the 24 h purge job (set back to null) -------------
  extracted       jsonb,                     -- name/dob/gender/last4/photo etc.
  doc_path        text,                      -- storage path of the uploaded Aadhaar
  selfie_path     text,                      -- storage path of the liveness selfie
  purged          boolean not null default false,
  created_at      timestamptz not null default now(),
  purge_at        timestamptz not null default (now() + interval '24 hours')
);
create index aadhaar_checks_user_idx on public.aadhaar_checks (user_id);
create index aadhaar_checks_purge_idx on public.aadhaar_checks (purge_at) where not purged;

comment on table public.aadhaar_checks is
  'One row per Aadhaar verification attempt. extracted/doc_path/selfie_path are purged after 24 h (CLAUDE privacy). Admin-only + service-role.';

-- --- aadhaar_identities (one Aadhaar ↔ one account) -------------------------
create table if not exists public.aadhaar_identities (
  fingerprint  text primary key,             -- HMAC-SHA256(name|dob|gender|last4, server secret)
  user_id      uuid not null references public.profiles (id) on delete cascade,
  verified_at  timestamptz not null default now()
);
create unique index if not exists aadhaar_identities_user_idx on public.aadhaar_identities (user_id);

comment on table public.aadhaar_identities is
  'Non-reversible fingerprint linking one Aadhaar to one account. The only Aadhaar-derived value kept past 24 h.';

-- --- user_sanctions ---------------------------------------------------------
create table if not exists public.user_sanctions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         sanction_kind not null,
  source       sanction_source not null,
  status       sanction_status not null default 'active',
  reason       text,
  evidence_id  uuid,                          -- call_violations.id (Phase 18), optional
  created_by   uuid references public.profiles (id),  -- null when raised by the AI
  created_at   timestamptz not null default now(),
  reviewed_by  uuid references public.profiles (id),
  reviewed_at  timestamptz,
  review_note  text
);
create index user_sanctions_user_idx on public.user_sanctions (user_id);
create index user_sanctions_active_idx on public.user_sanctions (user_id) where status = 'active';

comment on table public.user_sanctions is
  'Temporary (pending admin review) or permanent account bans. AI only ever creates temporary ones; permanent is always an admin decision.';

-- --- identity_blocklist -----------------------------------------------------
create table if not exists public.identity_blocklist (
  fingerprint  text primary key,
  sanction_id  uuid references public.user_sanctions (id) on delete set null,
  created_at   timestamptz not null default now()
);

comment on table public.identity_blocklist is
  'Fingerprints of permanently-banned people, blocked at re-verification.';

-- --- admin_audit_log (append-only) ------------------------------------------
create table if not exists public.admin_audit_log (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references public.profiles (id),
  action       text not null,
  target_type  text,
  target_id    uuid,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index admin_audit_actor_idx on public.admin_audit_log (created_at desc);

comment on table public.admin_audit_log is 'Every admin action. Insert-only; never updated or deleted.';

-- ============================================================================
-- Helper functions
-- ============================================================================

-- Is this user Aadhaar-verified? (SECURITY DEFINER: used by RLS/triggers.)
create or replace function public.is_verified(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select aadhaar_verified from public.profiles where id = uid), false);
$$;

-- Does this user have an active (un-reviewed temporary, or permanent) ban?
create or replace function public.has_active_sanction(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_sanctions
    where user_id = uid and status = 'active'
  );
$$;

-- ============================================================================
-- Guard: users can never set their own verified flag
-- ============================================================================
create or replace function public.guard_profile_verification()
returns trigger
language plpgsql
as $$
begin
  -- auth.uid() is null for the service role (verification pipeline / admin RPCs).
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.aadhaar_verified := false;
      new.aadhaar_verified_at := null;
    else
      new.aadhaar_verified := old.aadhaar_verified;
      new.aadhaar_verified_at := old.aadhaar_verified_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_verification on public.profiles;
create trigger profiles_guard_verification
  before insert or update on public.profiles
  for each row execute function public.guard_profile_verification();

-- ============================================================================
-- Chat gate: both participants must be verified and un-sanctioned
-- (re-declares enforce_message_rules from 0014 with the extra checks)
-- ============================================================================
create or replace function public.enforce_message_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  st conversation_status;
  a uuid;
  b uuid;
begin
  select c.status, m.user_a, m.user_b into st, a, b
  from public.conversations c
  join public.matches m on m.id = c.match_id
  where c.id = new.conversation_id;

  if st is null then
    raise exception 'Conversation not found.' using errcode = 'check_violation';
  end if;
  if new.sender_id not in (a, b) then
    raise exception 'You are not part of this conversation.' using errcode = 'check_violation';
  end if;
  if st <> 'active' then
    raise exception 'This conversation has been closed.' using errcode = 'check_violation';
  end if;
  if public.is_blocked_pair(a, b) then
    raise exception 'You can no longer message this person.' using errcode = 'check_violation';
  end if;
  -- Phase 17: identity gate.
  if not public.is_verified(new.sender_id) then
    raise exception 'Verify your identity with Aadhaar before chatting.' using errcode = 'check_violation';
  end if;
  if not public.is_verified(case when new.sender_id = a then b else a end) then
    raise exception 'You can chat once the other person has verified their identity.' using errcode = 'check_violation';
  end if;
  if public.has_active_sanction(new.sender_id) then
    raise exception 'Your account is under review and cannot send messages.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- (trigger messages_enforce_rules from 0014 still points at this function)

-- ============================================================================
-- Admin RPCs (SECURITY DEFINER; admin-gated). All write an audit row.
-- ============================================================================

-- Revoke a user's verification (sets them back to unverified).
create or replace function public.admin_revoke_verification(p_user uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update public.profiles set aadhaar_verified = false, aadhaar_verified_at = null where id = p_user;
  delete from public.aadhaar_identities where user_id = p_user;
  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), 'revoke_verification', 'user', p_user, jsonb_build_object('reason', p_reason));
end;
$$;

-- Review an active sanction: overturn (unblock) or make permanent (ban).
-- Supabase auth-level ban (auth.users.banned_until) is applied by the server
-- route after this RPC; this manages our own tables + audit.
create or replace function public.admin_review_sanction(p_sanction uuid, p_permanent boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.user_sanctions%rowtype;
  fp text;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select * into s from public.user_sanctions where id = p_sanction;
  if s.id is null then raise exception 'sanction not found'; end if;

  if p_permanent then
    -- Still in force (status 'active'), now permanent.
    update public.user_sanctions
      set status = 'active', kind = 'permanent',
          reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
      where id = p_sanction;
    -- Blocklist this person's Aadhaar fingerprint, if we know it.
    select fingerprint into fp from public.aadhaar_identities where user_id = s.user_id;
    if fp is not null then
      insert into public.identity_blocklist (fingerprint, sanction_id)
      values (fp, p_sanction) on conflict (fingerprint) do nothing;
    end if;
  else
    update public.user_sanctions
      set status = 'overturned',
          reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
      where id = p_sanction;
  end if;

  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(),
          case when p_permanent then 'ban_permanent' else 'unblock' end,
          'user', s.user_id,
          jsonb_build_object('sanction_id', p_sanction, 'note', p_note));
end;
$$;

-- Admin raises a manual sanction (e.g. from a report).
create or replace function public.admin_create_sanction(p_user uuid, p_permanent boolean, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  fp text;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  -- Both temporary and permanent are in force (status 'active'); kind differs.
  insert into public.user_sanctions (user_id, kind, source, status, reason, created_by, reviewed_by, reviewed_at)
  values (p_user,
          case when p_permanent then 'permanent' else 'temporary_pending_review' end,
          'admin', 'active', p_reason, auth.uid(),
          case when p_permanent then auth.uid() else null end,
          case when p_permanent then now() else null end)
  returning id into new_id;

  if p_permanent then
    select fingerprint into fp from public.aadhaar_identities where user_id = p_user;
    if fp is not null then
      insert into public.identity_blocklist (fingerprint, sanction_id)
      values (fp, new_id) on conflict (fingerprint) do nothing;
    end if;
  end if;

  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), case when p_permanent then 'ban_permanent' else 'suspend' end,
          'user', p_user, jsonb_build_object('reason', p_reason, 'sanction_id', new_id));
  return new_id;
end;
$$;

grant execute on function public.admin_revoke_verification(uuid, text) to authenticated;
grant execute on function public.admin_review_sanction(uuid, boolean, text) to authenticated;
grant execute on function public.admin_create_sanction(uuid, boolean, text) to authenticated;

-- ============================================================================
-- RLS
-- ============================================================================
alter table public.aadhaar_checks     enable row level security;
alter table public.aadhaar_identities enable row level security;
alter table public.user_sanctions     enable row level security;
alter table public.identity_blocklist enable row level security;
alter table public.admin_audit_log    enable row level security;

-- aadhaar_checks: only admins may read (contains ID docs); service role bypasses.
-- Users do NOT read raw rows back — the verify route returns only the result.
create policy aadhaar_checks_admin on public.aadhaar_checks for select to authenticated
using (public.is_admin());

-- A user may see their own sanctions (so the app can explain the ban); admins see all.
create policy sanctions_select on public.user_sanctions for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());

-- identity_blocklist & aadhaar_identities: admin-only reads (service role writes).
create policy blocklist_admin on public.identity_blocklist for select to authenticated
using (public.is_admin());
create policy identities_admin on public.aadhaar_identities for select to authenticated
using (public.is_admin());

-- audit log: admin read-only; inserts happen via SECURITY DEFINER RPCs / service role.
create policy audit_admin_read on public.admin_audit_log for select to authenticated
using (public.is_admin());

-- ============================================================================
-- Private storage bucket for Aadhaar uploads (no public/user read policy;
-- admins read via short-lived signed URLs minted server-side).
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('aadhaar-uploads', 'aadhaar-uploads', false)
on conflict (id) do nothing;
