-- ============================================================================
-- 0018 — Remember onboarding progress
-- ============================================================================
-- Users who left onboarding part-way restarted near the beginning. Store the
-- furthest step reached so the wizard resumes exactly where they stopped, and
-- once onboarding_completed is true the app never sends them back to it.

alter table public.profiles
  add column if not exists onboarding_step smallint not null default 0
  check (onboarding_step between 0 and 20);

-- Anyone already complete is "past the last step".
update public.profiles set onboarding_step = 7 where onboarding_completed and onboarding_step < 7;
