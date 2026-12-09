-- ============================================================================
-- 0021 — Phase 18: Safe video calls with an AI safety guard
-- ============================================================================
-- A call needs: mutual match, BOTH users Aadhaar-verified (Phase 17), neither
-- sanctioned, the chat at the 'values' stage, and BOTH to consent. A server-side
-- guard watches the streams; on a violation it ends the call, raises a temporary
-- sanction (pending admin review) and saves only the 30 s evidence span.
--
--   * calls            — one row per call request/session.
--   * call_consents    — per-user consent to the safety guard.
--   * call_violations  — what the guard caught + the evidence path.
-- ============================================================================

do $$ begin
  create type call_status as enum ('requested', 'accepted', 'declined', 'live', 'ended', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type call_end_reason as enum ('completed', 'declined', 'cancelled', 'timeout', 'safety_guard', 'reported', 'left');
exception when duplicate_object then null; end $$;

do $$ begin
  create type violation_kind as enum ('nudity', 'gesture', 'abuse');
exception when duplicate_object then null; end $$;

do $$ begin
  create type violation_status as enum ('pending', 'upheld', 'overturned');
exception when duplicate_object then null; end $$;

-- --- calls ------------------------------------------------------------------
create table if not exists public.calls (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid not null references public.matches (id) on delete cascade,
  caller_id     uuid not null references public.profiles (id) on delete cascade,
  callee_id     uuid not null references public.profiles (id) on delete cascade,
  status        call_status not null default 'requested',
  end_reason    call_end_reason,
  room_name     text not null,                 -- LiveKit room ('call_<id>')
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  ended_at      timestamptz
);
create index calls_callee_idx on public.calls (callee_id, status);
create index calls_match_idx on public.calls (match_id);

comment on table public.calls is 'Video call sessions. Only participants (RLS) + service role.';

-- --- call_consents ----------------------------------------------------------
create table if not exists public.call_consents (
  call_id         uuid not null references public.calls (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  consent_version text not null default 'v1',
  consented_at    timestamptz not null default now(),
  primary key (call_id, user_id)
);

-- --- call_violations --------------------------------------------------------
create table if not exists public.call_violations (
  id            uuid primary key default gen_random_uuid(),
  call_id       uuid not null references public.calls (id) on delete cascade,
  offender_id   uuid not null references public.profiles (id) on delete cascade,
  kind          violation_kind not null,
  scores        jsonb not null default '{}'::jsonb,
  transcript    text,
  evidence_path text,                           -- storage path in 'call-evidence'
  span_start    timestamptz,
  span_end      timestamptz,
  status        violation_status not null default 'pending',
  sanction_id   uuid references public.user_sanctions (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index call_violations_offender_idx on public.call_violations (offender_id);
create index call_violations_status_idx on public.call_violations (status);

comment on table public.call_violations is
  'What the AI guard caught in a call + the 30 s evidence. Admin-only / service role.';

-- ============================================================================
-- Can these two start a call? (used by the token route; SECURITY DEFINER so it
-- can read both sides private verification / sanction state)
-- ============================================================================
create or replace function public.can_call(p_match uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches m
    join public.conversations c on c.match_id = m.id
    where m.id = p_match
      and p_user in (m.user_a, m.user_b)
      and m.status = 'mutual'
      and c.status = 'active'
      and c.stage in ('values', 'future')
      and public.is_verified(m.user_a) and public.is_verified(m.user_b)
      and not public.has_active_sanction(m.user_a) and not public.has_active_sanction(m.user_b)
      and not public.is_blocked_pair(m.user_a, m.user_b)
  );
$$;

-- ============================================================================
-- RLS
-- ============================================================================
alter table public.calls           enable row level security;
alter table public.call_consents   enable row level security;
alter table public.call_violations enable row level security;

-- calls: a participant may read their own calls; writes go through the service
-- role (the API routes), so no user insert/update policy.
create policy calls_select on public.calls for select to authenticated
using (caller_id = (select auth.uid()) or callee_id = (select auth.uid()) or public.is_admin());

-- consents: a user may see/insert their own consent for a call they're in.
create policy consents_select on public.call_consents for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());

-- violations: offender may see their own (to understand the ban); admin sees all.
create policy violations_select on public.call_violations for select to authenticated
using (offender_id = (select auth.uid()) or public.is_admin());

-- ============================================================================
-- Realtime: ring / accept / end notifications
-- ============================================================================
do $$ begin
  alter publication supabase_realtime add table public.calls;
exception when duplicate_object then null; end $$;

-- ============================================================================
-- Private evidence bucket (admin reads via short-lived signed URLs server-side)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('call-evidence', 'call-evidence', false)
on conflict (id) do nothing;
