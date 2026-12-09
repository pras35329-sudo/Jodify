-- ============================================================================
-- 0019 — Research study infrastructure (Phase 16)
-- ============================================================================
-- Turns the app into a measurable study:
--   * survey_responses gets outcome variables (marriage intention), quality
--     metadata (attention check, completion time) and an is_synthetic flag so
--     seeded demo rows are NEVER mixed into real results
--   * readiness_checkins  — Marriage Readiness Index, repeated over time
--   * feature_events      — which features someone used (the "treatment")
--   * study_sessions / study_responses — blind matching evaluation + SUS
-- ============================================================================

-- --- Survey: outcomes, quality, provenance ----------------------------------
alter table public.survey_responses add column if not exists outcome jsonb not null default '{}'::jsonb;
alter table public.survey_responses add column if not exists meta jsonb not null default '{}'::jsonb;
alter table public.survey_responses add column if not exists is_synthetic boolean not null default false;

comment on column public.survey_responses.outcome is
  'Dependent variables: intent_3y (1-5), want_marriage, relationship_status, education, employment.';
comment on column public.survey_responses.meta is
  'Quality metadata: duration_ms, attention_ok, version, source.';

-- Every row that existed before this migration came from the seed generator.
update public.survey_responses set is_synthetic = true where not is_synthetic and outcome = '{}'::jsonb;

-- Public submissions can never claim to be synthetic (keeps the flag honest).
create or replace function public.guard_survey_insert()
returns trigger
language plpgsql
as $$
begin
  if auth.role() in ('anon', 'authenticated') then
    new.is_synthetic := false;
  end if;
  return new;
end;
$$;

drop trigger if exists survey_guard on public.survey_responses;
create trigger survey_guard
  before insert on public.survey_responses
  for each row execute function public.guard_survey_insert();

-- --- Readiness Index check-ins ----------------------------------------------
create table if not exists public.readiness_checkins (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null default 'checkin' check (kind in ('baseline', 'checkin')),
  answers    jsonb not null,
  scores     jsonb not null,
  readiness  numeric(5,1),
  created_at timestamptz not null default now()
);
create index if not exists readiness_checkins_user_idx on public.readiness_checkins (user_id, created_at);
alter table public.readiness_checkins enable row level security;

drop policy if exists readiness_owner_select on public.readiness_checkins;
create policy readiness_owner_select on public.readiness_checkins for select to authenticated
using (user_id = (select auth.uid()));
-- Inserts go through the server (scores computed there), not the client.

-- --- Feature usage log (treatment variable for the causal analysis) ---------
create table if not exists public.feature_events (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  feature text not null,
  meta    jsonb not null default '{}'::jsonb,
  at      timestamptz not null default now()
);
create index if not exists feature_events_user_idx on public.feature_events (user_id, at);
alter table public.feature_events enable row level security;

drop policy if exists feature_events_owner on public.feature_events;
create policy feature_events_owner on public.feature_events for select to authenticated
using (user_id = (select auth.uid()));

create or replace function public.log_feature(p_feature text, p_meta jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.feature_events (user_id, feature, meta)
  select auth.uid(), left(p_feature, 40), coalesce(p_meta, '{}'::jsonb)
  where auth.uid() is not null;
$$;
grant execute on function public.log_feature(text, jsonb) to authenticated;

-- --- Blind matching study (our ranker vs random) + SUS ----------------------
create table if not exists public.study_sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  items      jsonb not null,           -- [{candidate_id, arm: 'model'|'random'}] — arms hidden from the client
  created_at timestamptz not null default now()
);
alter table public.study_sessions enable row level security;   -- server (service role) only

create table if not exists public.study_responses (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.study_sessions (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  ratings     jsonb not null,          -- [{candidate_id, arm, rating 1-5}]
  sus         jsonb not null,          -- {q1..q10: 1-5}
  sus_score   numeric(5,1),
  feedback    text,
  created_at  timestamptz not null default now(),
  unique (session_id)
);
alter table public.study_responses enable row level security;   -- server (service role) only
