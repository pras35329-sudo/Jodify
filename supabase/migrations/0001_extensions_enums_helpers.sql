-- ============================================================================
-- 0001 — Extensions, enum types, and shared helper functions
-- ============================================================================
-- Jodify schema foundation. Everything else builds on this file.
-- Enums are guarded with DO blocks so re-running is safe during development.
-- ============================================================================

-- --- Extensions -------------------------------------------------------------
create extension if not exists pgcrypto;                 -- gen_random_uuid()
create extension if not exists vector;                   -- pgvector (embeddings)

-- --- Enum types -------------------------------------------------------------
-- Cross-cutting, logic-bearing types get real enums (self-documenting for viva).
-- Narrow, single-use option sets (e.g. blueprint answers) use TEXT + CHECK.

do $$ begin
  create type app_role as enum ('user', 'moderator', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type gender_identity as enum
    ('woman', 'man', 'non_binary', 'trans_woman', 'trans_man', 'genderqueer', 'self_describe');
exception when duplicate_object then null; end $$;

do $$ begin
  create type pronoun_set as enum ('she_her', 'he_him', 'they_them', 'custom');
exception when duplicate_object then null; end $$;

do $$ begin
  create type sexual_orientation as enum
    ('straight', 'gay', 'lesbian', 'bisexual', 'pansexual', 'asexual', 'queer', 'self_describe');
exception when duplicate_object then null; end $$;

do $$ begin
  create type relationship_intent as enum ('marriage', 'life_partnership', 'long_term');
exception when duplicate_object then null; end $$;

do $$ begin
  create type marriage_timeline as enum
    ('within_1_year', 'one_to_three_years', 'three_to_five_years', 'exploring');
exception when duplicate_object then null; end $$;

do $$ begin
  create type kids_preference as enum ('want', 'childfree', 'open', 'unsure');
exception when duplicate_object then null; end $$;

do $$ begin
  create type profile_managed_by as enum ('self', 'parent_guardian', 'both');
exception when duplicate_object then null; end $$;

do $$ begin
  create type diet_type as enum
    ('vegetarian', 'non_vegetarian', 'vegan', 'eggetarian', 'jain', 'no_preference');
exception when duplicate_object then null; end $$;

do $$ begin
  create type city_tier as enum ('metro', 'tier_1', 'tier_2', 'tier_3', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type interaction_type as enum ('like', 'pass');
exception when duplicate_object then null; end $$;

do $$ begin
  create type match_status as enum ('pending', 'mutual', 'closed', 'expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type conversation_stage as enum ('light', 'values', 'future');
exception when duplicate_object then null; end $$;

do $$ begin
  create type conversation_status as enum ('active', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_reason as enum
    ('harassment', 'scam', 'dowry_demand', 'fake_profile', 'nudity', 'underage', 'hate_speech', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_status as enum ('open', 'reviewing', 'actioned', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type verification_kind as enum ('selfie');
exception when duplicate_object then null; end $$;

do $$ begin
  create type verification_status as enum ('pending', 'verified', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type moderation_target_type as enum ('message', 'image', 'profile', 'bio');
exception when duplicate_object then null; end $$;

do $$ begin
  create type moderation_status as enum ('pending', 'approved', 'rejected', 'escalated');
exception when duplicate_object then null; end $$;

do $$ begin
  create type moderation_label as enum
    ('toxicity', 'scam', 'dowry', 'nsfw', 'spam', 'underage', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type family_link_status as enum ('pending', 'active', 'revoked');
exception when duplicate_object then null; end $$;

do $$ begin
  create type event_status as enum ('draft', 'published', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type rsvp_status as enum ('going', 'waitlist', 'cancelled');
exception when duplicate_object then null; end $$;

-- --- Shared trigger: keep updated_at fresh ----------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
