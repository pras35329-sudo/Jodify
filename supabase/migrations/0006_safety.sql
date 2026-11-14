-- ============================================================================
-- 0006 — Trust & safety (CLAUDE §6 F13)
-- ============================================================================
-- blocks, reports, verifications (selfie), moderation_queue
-- ============================================================================

-- --- blocks -----------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_no_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

comment on table public.blocks is 'User A blocks user B. Enforced in profile visibility RLS.';

-- --- reports ----------------------------------------------------------------
create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete set null,
  message_id       uuid references public.messages (id) on delete set null,
  reason           report_reason not null,
  details          text,
  status           report_status not null default 'open',
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz,
  resolved_by      uuid references public.profiles (id)
);
create index reports_status_idx on public.reports (status);
create index reports_reported_user_idx on public.reports (reported_user_id);

comment on table public.reports is 'User reports. Reviewed via the admin moderation queue.';

-- --- verifications (selfie vs profile photo, DeepFace) -----------------------
create table public.verifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        verification_kind not null default 'selfie',
  status      verification_status not null default 'pending',
  score       numeric(6,4),            -- face-match confidence from DeepFace
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);
create index verifications_user_idx on public.verifications (user_id);

comment on table public.verifications is 'Selfie verification attempts. Badge granted on verified status.';

-- --- moderation_queue -------------------------------------------------------
create table public.moderation_queue (
  id          uuid primary key default gen_random_uuid(),
  target_type moderation_target_type not null,
  target_id   uuid,                    -- id of the message/photo/profile in question
  user_id     uuid references public.profiles (id) on delete set null, -- content owner
  label       moderation_label not null,
  score       numeric(6,4),
  status      moderation_status not null default 'pending',
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id)
);
create index moderation_queue_status_idx on public.moderation_queue (status);

comment on table public.moderation_queue is 'Auto + manual moderation items. Admin/service-role access only.';
