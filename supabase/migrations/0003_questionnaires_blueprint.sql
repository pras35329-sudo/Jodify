-- ============================================================================
-- 0003 — Onboarding questionnaires + Life Blueprint (CLAUDE §4)
-- ============================================================================
-- `questionnaire_answers`: flexible per-section store (raw answers + computed
--   scores as JSONB) — keeps the ML side free to evolve scoring.
-- `blueprint`: explicit columns because Life Blueprint alignment (F2) is a
--   first-class matching signal and benefits from a typed, queryable shape.
-- ============================================================================

-- --- questionnaire_answers --------------------------------------------------
-- One row per (user, section). Sections: personality_values | financial |
-- conflict | wedding | interests. `answers` = raw responses, `scores` = derived
-- vectors (e.g. Big Five, conflict-style weights) computed by the ML service.
create table public.questionnaire_answers (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  section      text not null check (section in
                 ('personality_values', 'financial', 'conflict', 'wedding', 'interests')),
  answers      jsonb not null default '{}'::jsonb,
  scores       jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, section)
);
create index questionnaire_answers_user_idx on public.questionnaire_answers (user_id);

comment on table public.questionnaire_answers is
  'Per-section onboarding answers + computed scores (Big Five, conflict styles, financial, wedding).';

create trigger questionnaire_answers_set_updated_at
  before update on public.questionnaire_answers
  for each row execute function public.set_updated_at();

-- --- blueprint (Life Blueprint, CLAUDE §4.2) --------------------------------
create table public.blueprint (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  career_after_marriage text check (career_after_marriage in
                          ('both_work', 'flexible', 'one_partner_home')),
  living_arrangement   text check (living_arrangement in
                          ('nuclear', 'joint', 'near_family', 'flexible')),
  chores_split         text check (chores_split in
                          ('equal', 'by_preference', 'hire_help')),
  finances             text check (finances in ('joint', 'separate', 'hybrid')),
  relocation           text check (relocation in ('yes', 'no', 'open')),
  surname_change       text check (surname_change in
                          ('yes', 'no', 'either', 'not_applicable')),
  caring_for_parents   text check (caring_for_parents in
                          ('shared_both_sides', 'my_side', 'their_side', 'discuss')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.blueprint is
  'Life Blueprint: post-marriage expectations. Drives F2 mismatch detection and scoring.';

create trigger blueprint_set_updated_at
  before update on public.blueprint
  for each row execute function public.set_updated_at();
