-- ============================================================================
-- 0007 — Family Mode, Couple Mode, Community meetups, Research survey
-- ============================================================================
-- family_links      : parent/guardian <-> member, consent-based (F7)
-- couple_checkins   : monthly relationship check-ins on a match (F16)
-- events / rsvps    : community meetups (F14)
-- survey_responses  : anonymous Marriage Attitudes Lab survey (§7)
-- ============================================================================

-- --- family_links (F7) ------------------------------------------------------
-- A guardian is linked to a member with the member's consent. Guardian can
-- *suggest* profiles but never see chats (enforced by RLS: no messages access).
create table public.family_links (
  id               uuid primary key default gen_random_uuid(),
  guardian_id      uuid not null references public.profiles (id) on delete cascade,
  member_id        uuid not null references public.profiles (id) on delete cascade,
  status           family_link_status not null default 'pending',
  can_suggest      boolean not null default true,
  can_view_profile boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint family_links_distinct check (guardian_id <> member_id),
  unique (guardian_id, member_id)
);
create index family_links_member_idx on public.family_links (member_id);

comment on table public.family_links is
  'Consent-based guardian<->member link. Guardian can suggest only; never sees chats. Member can revoke.';

create trigger family_links_set_updated_at
  before update on public.family_links
  for each row execute function public.set_updated_at();

-- --- couple_checkins (F16) --------------------------------------------------
create table public.couple_checkins (
  id                  uuid primary key default gen_random_uuid(),
  match_id            uuid not null references public.matches (id) on delete cascade,
  author_id           uuid not null references public.profiles (id) on delete cascade,
  period_month        date not null,          -- first day of the month checked in
  mood                smallint check (mood between 1 and 5),
  communication_score smallint check (communication_score between 1 and 5),
  goals               text,
  notes               text,
  created_at          timestamptz not null default now()
);
create index couple_checkins_match_idx on public.couple_checkins (match_id);

comment on table public.couple_checkins is 'Monthly relationship check-ins for matches in Couple Mode.';

-- --- events (F14) -----------------------------------------------------------
create table public.events (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.profiles (id) on delete cascade,
  title       text not null,
  description text,
  category    text check (category in
                ('trek', 'book_club', 'cooking', 'volunteering', 'sports', 'other')),
  city        text,
  venue       text,
  starts_at   timestamptz,
  capacity    integer check (capacity > 0),
  status      event_status not null default 'published',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index events_city_idx on public.events (city);
create index events_status_idx on public.events (status);

comment on table public.events is 'Community meetups by city. Recommended via interest clustering (Phase 11).';

create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- --- rsvps ------------------------------------------------------------------
create table public.rsvps (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  status     rsvp_status not null default 'going',
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index rsvps_event_idx on public.rsvps (event_id);

comment on table public.rsvps is 'Event RSVPs with capacity/waitlist handling in app.';

-- --- survey_responses (anonymous, §7) ---------------------------------------
-- Separate from profiles. May be submitted via a public link WITHOUT an account.
create table public.survey_responses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,  -- optional
  consent    boolean not null default false,
  answers    jsonb not null default '{}'::jsonb,   -- Likert responses
  age_group  text,
  gender     text,
  city_tier  text,
  created_at timestamptz not null default now()
);

comment on table public.survey_responses is
  'Anonymous Marriage Attitudes survey. Public submission allowed; reads are admin/service-role only.';
