-- ============================================================================
-- 0008 — Row Level Security: enable + policies for every table
-- ============================================================================
-- Principles:
--  * Default deny. RLS is ON for all tables; only listed policies grant access.
--  * The `service_role` key (used by the ML service / server actions) BYPASSES
--    RLS, so pipeline writes (embeddings, daily_suggestions, matches, moderation)
--    need no explicit policy — normal users simply can't do them.
--  * auth.uid() is wrapped in (select auth.uid()) so Postgres caches it per query.
-- ============================================================================

-- --- Membership helper functions (SECURITY DEFINER to avoid RLS recursion) ---
create or replace function public.is_in_match(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match_id
      and auth.uid() in (m.user_a, m.user_b)
  );
$$;

create or replace function public.is_in_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversations c
    join public.matches m on m.id = c.match_id
    where c.id = p_conversation_id
      and auth.uid() in (m.user_a, m.user_b)
  );
$$;

-- --- Enable RLS on everything ----------------------------------------------
alter table public.profiles              enable row level security;
alter table public.identity              enable row level security;
alter table public.preferences           enable row level security;
alter table public.photos                enable row level security;
alter table public.questionnaire_answers enable row level security;
alter table public.blueprint             enable row level security;
alter table public.embeddings            enable row level security;
alter table public.interactions          enable row level security;
alter table public.daily_suggestions     enable row level security;
alter table public.matches               enable row level security;
alter table public.conversations         enable row level security;
alter table public.messages              enable row level security;
alter table public.blocks                enable row level security;
alter table public.reports               enable row level security;
alter table public.verifications         enable row level security;
alter table public.moderation_queue      enable row level security;
alter table public.family_links          enable row level security;
alter table public.couple_checkins       enable row level security;
alter table public.events                enable row level security;
alter table public.rsvps                 enable row level security;
alter table public.survey_responses      enable row level security;

-- ============================================================================
-- profiles
-- ============================================================================
-- Owner sees own row; others see it only if discoverable and not blocked
-- (either direction). NOTE: discreet-mode match-gating is refined in Phase 5.
create policy profiles_select on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or (
    is_discoverable = true
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = (select auth.uid()) and b.blocked_id = profiles.id)
         or (b.blocker_id = profiles.id and b.blocked_id = (select auth.uid()))
    )
  )
  or public.is_admin()
);

create policy profiles_insert on public.profiles for insert to authenticated
with check (id = (select auth.uid()));

create policy profiles_update on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ============================================================================
-- identity / preferences / questionnaire_answers / blueprint  — owner only
-- ============================================================================
create policy identity_owner on public.identity for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy preferences_owner on public.preferences for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy questionnaire_owner on public.questionnaire_answers for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy blueprint_owner on public.blueprint for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ============================================================================
-- embeddings — owner may read; writes are service-role only (no write policy)
-- ============================================================================
create policy embeddings_select_owner on public.embeddings for select to authenticated
using (user_id = (select auth.uid()));

-- ============================================================================
-- photos — owner manages; others view photos of visible profiles
-- ============================================================================
create policy photos_owner on public.photos for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy photos_select_visible on public.photos for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = photos.user_id
      and p.is_discoverable = true
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = (select auth.uid()))
      )
  )
);

-- ============================================================================
-- interactions — actor manages own; targets cannot see who liked them
-- ============================================================================
create policy interactions_owner on public.interactions for all to authenticated
using (actor_id = (select auth.uid())) with check (actor_id = (select auth.uid()));

-- ============================================================================
-- daily_suggestions — user reads own; may mark seen/acted
-- ============================================================================
create policy daily_suggestions_select on public.daily_suggestions for select to authenticated
using (user_id = (select auth.uid()));

create policy daily_suggestions_update on public.daily_suggestions for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ============================================================================
-- matches — both participants can read; status flips handled server-side
-- ============================================================================
create policy matches_select on public.matches for select to authenticated
using ((select auth.uid()) in (user_a, user_b));

create policy matches_update on public.matches for update to authenticated
using ((select auth.uid()) in (user_a, user_b))
with check ((select auth.uid()) in (user_a, user_b));

-- ============================================================================
-- conversations — participants read + advance stage / close
-- ============================================================================
create policy conversations_select on public.conversations for select to authenticated
using (public.is_in_match(match_id));

create policy conversations_update on public.conversations for update to authenticated
using (public.is_in_match(match_id)) with check (public.is_in_match(match_id));

-- ============================================================================
-- messages — participants read; sender inserts into their own conversations
-- ============================================================================
create policy messages_select on public.messages for select to authenticated
using (public.is_in_conversation(conversation_id));

create policy messages_insert on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and public.is_in_conversation(conversation_id)
);

-- ============================================================================
-- blocks — owner (blocker) manages own
-- ============================================================================
create policy blocks_owner on public.blocks for all to authenticated
using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));

-- ============================================================================
-- reports — reporter files + sees own; admins see/modify all
-- ============================================================================
create policy reports_insert on public.reports for insert to authenticated
with check (reporter_id = (select auth.uid()));

create policy reports_select on public.reports for select to authenticated
using (reporter_id = (select auth.uid()) or public.is_admin());

create policy reports_admin_update on public.reports for update to authenticated
using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- verifications — owner reads/creates own; admins review
-- ============================================================================
create policy verifications_owner_select on public.verifications for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());

create policy verifications_owner_insert on public.verifications for insert to authenticated
with check (user_id = (select auth.uid()));

create policy verifications_admin_update on public.verifications for update to authenticated
using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- moderation_queue — admins only (service role writes bypass RLS)
-- ============================================================================
create policy moderation_admin_all on public.moderation_queue for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- family_links — either party reads; guardian requests; member controls consent
-- ============================================================================
create policy family_links_select on public.family_links for select to authenticated
using ((select auth.uid()) in (guardian_id, member_id));

create policy family_links_insert on public.family_links for insert to authenticated
with check (guardian_id = (select auth.uid()));

-- Either party may update (member accepts/revokes; guardian edits suggestions).
create policy family_links_update on public.family_links for update to authenticated
using ((select auth.uid()) in (guardian_id, member_id))
with check ((select auth.uid()) in (guardian_id, member_id));

create policy family_links_delete on public.family_links for delete to authenticated
using ((select auth.uid()) in (guardian_id, member_id));

-- ============================================================================
-- couple_checkins — only the two people in the match
-- ============================================================================
create policy couple_checkins_select on public.couple_checkins for select to authenticated
using (public.is_in_match(match_id));

create policy couple_checkins_insert on public.couple_checkins for insert to authenticated
with check (author_id = (select auth.uid()) and public.is_in_match(match_id));

-- ============================================================================
-- events — published visible to all authed; creator manages own (incl. drafts)
-- ============================================================================
create policy events_select on public.events for select to authenticated
using (status = 'published' or creator_id = (select auth.uid()) or public.is_admin());

create policy events_insert on public.events for insert to authenticated
with check (creator_id = (select auth.uid()));

create policy events_update on public.events for update to authenticated
using (creator_id = (select auth.uid()) or public.is_admin())
with check (creator_id = (select auth.uid()) or public.is_admin());

create policy events_delete on public.events for delete to authenticated
using (creator_id = (select auth.uid()) or public.is_admin());

-- ============================================================================
-- rsvps — user manages own; event creator can see their event's attendees
-- ============================================================================
create policy rsvps_owner on public.rsvps for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy rsvps_creator_select on public.rsvps for select to authenticated
using (
  exists (select 1 from public.events e
          where e.id = rsvps.event_id and e.creator_id = (select auth.uid()))
);

-- ============================================================================
-- survey_responses — anyone (incl. anon public link) may submit; reads locked
-- ============================================================================
create policy survey_insert_public on public.survey_responses for insert to anon, authenticated
with check (consent = true);

create policy survey_admin_select on public.survey_responses for select to authenticated
using (public.is_admin());
