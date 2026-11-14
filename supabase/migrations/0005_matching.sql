-- ============================================================================
-- 0005 — Matching & messaging core
-- ============================================================================
-- interactions      : directional like/pass
-- daily_suggestions : the curated "today's batch" (max 5/day/user)
-- matches           : a pair record (canonical ordering user_a < user_b)
-- conversations     : one per mutual match, with guided stage
-- messages          : chat messages
-- ============================================================================

-- --- interactions (directional) ---------------------------------------------
create table public.interactions (
  id         bigint generated always as identity primary key,
  actor_id   uuid not null references public.profiles (id) on delete cascade,
  target_id  uuid not null references public.profiles (id) on delete cascade,
  type       interaction_type not null,
  created_at timestamptz not null default now(),
  constraint interactions_no_self check (actor_id <> target_id),
  unique (actor_id, target_id)
);
create index interactions_target_idx on public.interactions (target_id);
create index interactions_actor_idx on public.interactions (actor_id);

comment on table public.interactions is 'Directional like/pass. Mutual likes become a match.';

-- --- daily_suggestions (today's curated batch) ------------------------------
create table public.daily_suggestions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  candidate_id  uuid not null references public.profiles (id) on delete cascade,
  suggested_on  date not null default current_date,
  rank          smallint not null,
  score         numeric(6,4),
  seen          boolean not null default false,
  acted         boolean not null default false,  -- user liked/passed this suggestion
  created_at    timestamptz not null default now(),
  constraint daily_suggestions_no_self check (user_id <> candidate_id),
  unique (user_id, candidate_id, suggested_on)
);
create index daily_suggestions_user_day_idx on public.daily_suggestions (user_id, suggested_on);

comment on table public.daily_suggestions is 'Curated daily batch (max 5/user/day). Written by the ML pipeline.';

-- --- matches (canonical pair) -----------------------------------------------
create table public.matches (
  id                 uuid primary key default gen_random_uuid(),
  user_a             uuid not null references public.profiles (id) on delete cascade,
  user_b             uuid not null references public.profiles (id) on delete cascade,
  status             match_status not null default 'pending',
  compatibility_score numeric(6,4),
  reciprocal_score   numeric(6,4),
  matched_on         date not null default current_date,

  -- Couple Mode (F16): set when both users mark "we're together".
  is_couple          boolean not null default false,
  couple_since       date,

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Canonical ordering prevents duplicate (a,b)/(b,a) rows.
  constraint matches_canonical_order check (user_a < user_b),
  unique (user_a, user_b)
);
create index matches_user_a_idx on public.matches (user_a);
create index matches_user_b_idx on public.matches (user_b);

comment on table public.matches is 'Pair record. Canonical user_a < user_b. Becomes mutual when both like.';

create trigger matches_set_updated_at
  before update on public.matches
  for each row execute function public.set_updated_at();

-- --- conversations (one per match) ------------------------------------------
create table public.conversations (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid not null unique references public.matches (id) on delete cascade,
  stage         conversation_stage not null default 'light',
  status        conversation_status not null default 'active',
  closed_by     uuid references public.profiles (id),
  closed_reason text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.conversations is 'One conversation per mutual match. Guided stages: light -> values -> future.';

create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- --- messages ---------------------------------------------------------------
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  body            text not null,
  flagged         boolean not null default false,
  flagged_label   moderation_label,
  created_at      timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

comment on table public.messages is 'Chat messages. Moderation (toxicity/scam/dowry) flags set in Phase 8.';
