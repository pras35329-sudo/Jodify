-- ============================================================================
-- 0002 — Core identity: profiles, identity (sensitive), preferences, photos
-- ============================================================================
-- Design notes:
--  * `profiles` holds public-ish fields + privacy toggles.
--  * `identity` isolates sensitive fields (orientation, gender history) so they
--    can carry stricter, owner-only RLS (CLAUDE §3: hidden by default).
--  * `preferences` holds matching criteria + the FAIRNESS flags: caste/religion
--    are never used by ranking unless the user explicitly opts in (CLAUDE §1.5).
--  * There is deliberately NO skin-tone / complexion column anywhere.
-- ============================================================================

-- --- profiles ---------------------------------------------------------------
create table public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  role                   app_role not null default 'user',

  -- Basics
  display_name           text,
  full_name              text,
  date_of_birth          date,                 -- 18+ enforced by trigger below
  bio                    text,
  interests              text[] not null default '{}',

  -- Identity (non-sensitive parts; orientation lives in `identity`)
  gender                 gender_identity,
  gender_self_describe   text,
  pronouns               pronoun_set,
  pronouns_custom        text,

  -- Intent
  relationship_intent    relationship_intent,
  marriage_timeline      marriage_timeline,
  kids                   kids_preference,
  managed_by             profile_managed_by not null default 'self',

  -- Optional background (all nullable; never required)
  religion               text,
  community              text,                 -- caste/community, optional
  mother_tongue          text,
  diet                   diet_type,
  education              text,
  profession             text,
  city                   text,
  city_tier              city_tier,
  relocation_willingness text check (relocation_willingness in ('yes', 'no', 'open')),
  height_cm              integer check (height_cm between 90 and 250),

  -- Badges / pledges
  no_dowry_pledge        boolean not null default false,

  -- Privacy controls (CLAUDE §3)
  is_discoverable        boolean not null default true,  -- master visibility / pause
  discreet_mode          boolean not null default false, -- visible only to mutual-pref matches
  photo_blur_until_match boolean not null default false,
  hide_from_city         boolean not null default false,
  hide_from_employer     boolean not null default false,

  onboarding_completed   boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

comment on table public.profiles is 'User profile. One row per auth user. No skin-tone field by policy.';
create index profiles_city_idx on public.profiles (city);
create index profiles_discoverable_idx on public.profiles (is_discoverable) where is_discoverable;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- --- identity (sensitive) ---------------------------------------------------
create table public.identity (
  user_id                     uuid primary key references public.profiles (id) on delete cascade,
  orientation                 sexual_orientation,
  orientation_self_describe   text,
  gender_history              text,                 -- optional, user-authored
  show_orientation_publicly   boolean not null default false,
  show_gender_history_publicly boolean not null default false,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

comment on table public.identity is 'Sensitive identity fields, owner-only RLS. Hidden from public cards by default.';

create trigger identity_set_updated_at
  before update on public.identity
  for each row execute function public.set_updated_at();

-- --- preferences (matching criteria + fairness flags) -----------------------
create table public.preferences (
  user_id                  uuid primary key references public.profiles (id) on delete cascade,
  interested_in            gender_identity[] not null default '{}',   -- multi-select
  age_min                  integer not null default 18 check (age_min >= 18),
  age_max                  integer not null default 60 check (age_max >= age_min),
  max_distance_km          integer check (max_distance_km > 0),
  preferred_cities         text[] not null default '{}',
  acceptable_intents       relationship_intent[] not null default '{}',
  timeline_overlap_required boolean not null default true,
  kids_is_dealbreaker      boolean not null default false,
  preferred_religion       text[] not null default '{}',
  preferred_community      text[] not null default '{}',
  diet_preference          text[] not null default '{}',
  dealbreakers             jsonb not null default '{}'::jsonb,

  -- FAIRNESS: these optional signals are excluded from ML ranking unless the
  -- user explicitly turns them on. Default OFF. (CLAUDE §1.5)
  use_caste_in_ranking     boolean not null default false,
  use_religion_in_ranking  boolean not null default false,

  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

comment on column public.preferences.use_caste_in_ranking is
  'Fairness flag: caste/community only affects ranking if explicitly true.';

create trigger preferences_set_updated_at
  before update on public.preferences
  for each row execute function public.set_updated_at();

-- --- photos (storage references; max 6 enforced in app + trigger) -----------
create table public.photos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  storage_path  text not null,
  position      smallint not null default 0 check (position between 0 and 5),
  is_primary    boolean not null default false,
  is_blurred    boolean not null default false,
  nsfw_checked  boolean not null default false,
  created_at    timestamptz not null default now()
);
create index photos_user_idx on public.photos (user_id);

comment on table public.photos is 'Profile photo references (max 6). Files live in Supabase Storage.';

-- ============================================================================
-- Triggers: 18+ enforcement, auto-provision profile on signup, admin helper
-- ============================================================================

-- Reject any DOB that makes the user under 18. Fires on insert and update.
create or replace function public.enforce_adult()
returns trigger
language plpgsql
as $$
begin
  if new.date_of_birth is not null
     and new.date_of_birth > (current_date - interval '18 years') then
    raise exception 'User must be at least 18 years old (date_of_birth=%).', new.date_of_birth
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger profiles_enforce_adult
  before insert or update of date_of_birth on public.profiles
  for each row execute function public.enforce_adult();

-- Auto-create a profile row when a new auth user signs up.
-- SECURITY DEFINER so it can insert past RLS; search_path pinned for safety.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(coalesce(new.email, 'member'), '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Is the current user an admin? Used by RLS on moderation/report tables.
-- SECURITY DEFINER avoids recursive RLS on profiles when evaluating policies.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'moderator')
  );
$$;
