-- ============================================================================
-- 0014 — Privacy & security hardening (Phase 14A)
-- ============================================================================
-- Fixes found in the Phase 14 audit:
--   * profiles were readable in full (DOB, full name, religion, caste) by ANY
--     signed-in user → raw rows are now owner/admin only; others go through the
--     `profile_cards` view, which exposes safe fields and only for people you
--     have a reason to see (suggested to you, matched, liked you, family).
--   * gender history leaked on cards → hidden unless the user opts in.
--   * photo blur, discreet mode, hide-from-city / workplace were stored but
--     never enforced → enforced here.
--   * chat moderation could be bypassed by inserting into messages directly →
--     only the moderated server route (service role) may write messages; closed
--     conversations and blocked pairs can no longer receive messages.
--   * match_candidates could be called for other users → caller-guarded.
-- ============================================================================

-- --- New profile columns ----------------------------------------------------
alter table public.profiles add column if not exists is_demo        boolean not null default false;
alter table public.profiles add column if not exists workplace      text;
alter table public.profiles add column if not exists last_active_at timestamptz;

comment on column public.profiles.is_demo is
  'Synthetic seed profile (academic demo). Badged in the UI and may auto-respond.';
comment on column public.profiles.workplace is
  'Optional company/college. Private; used only for "hide from my workplace".';

update public.profiles p set is_demo = true
from auth.users u
where u.id = p.id and u.email like 'seed+%@jodify.test' and not p.is_demo;

-- --- Inclusive gender matching ----------------------------------------------
-- "Women" includes trans women and "Men" includes trans men. Hiding gender
-- history on cards would be pointless if the filter itself segregated people.
create or replace function public.gender_matches(p_gender gender_identity, p_wanted gender_identity[])
returns boolean
language sql
immutable
as $$
  select p_gender is not null and (
    p_gender = any (p_wanted)
    or (p_gender = 'trans_woman' and 'woman' = any (p_wanted))
    or (p_gender = 'trans_man'   and 'man'   = any (p_wanted))
  );
$$;

-- Public gender label: gender history is shown only with explicit opt-in.
create or replace function public.public_gender(p_gender gender_identity, p_show_history boolean)
returns text
language sql
immutable
as $$
  select case
    when p_gender = 'trans_woman' and not coalesce(p_show_history, false) then 'woman'
    when p_gender = 'trans_man'   and not coalesce(p_show_history, false) then 'man'
    else p_gender::text
  end;
$$;

-- --- Who may see whom --------------------------------------------------------
create or replace function public.is_blocked_pair(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

create or replace function public.can_view_profile(p_target uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  discoverable boolean;
begin
  if me is null or p_target is null then return false; end if;
  if me = p_target then return true; end if;
  if public.is_admin() then return true; end if;
  if public.is_blocked_pair(me, p_target) then return false; end if;

  -- Existing relationships stay visible even if someone pauses discovery.
  if exists (select 1 from public.matches m
             where m.user_a = least(me, p_target) and m.user_b = greatest(me, p_target)) then
    return true;
  end if;
  if exists (select 1 from public.family_links f
             where f.status = 'active'
               and ((f.guardian_id = me and f.member_id = p_target)
                 or (f.guardian_id = p_target and f.member_id = me))) then
    return true;
  end if;

  select p.is_discoverable into discoverable from public.profiles p where p.id = p_target;
  if not coalesce(discoverable, false) then return false; end if;

  return exists (select 1 from public.daily_suggestions d
                 where d.user_id = me and d.candidate_id = p_target)
      or exists (select 1 from public.interactions i
                 where (i.actor_id = me and i.target_id = p_target)
                    or (i.actor_id = p_target and i.target_id = me and i.type = 'like'))
      or exists (select 1 from public.family_suggestions s
                 where s.candidate_id = p_target and (s.member_id = me or s.guardian_id = me));
end;
$$;

-- Photos: visible profile AND (no blur, or a mutual match / family link).
create or replace function public.can_view_photos(p_target uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  blur boolean;
begin
  if me is null or p_target is null then return false; end if;
  if me = p_target or public.is_admin() then return true; end if;
  if not public.can_view_profile(p_target) then return false; end if;
  select p.photo_blur_until_match into blur from public.profiles p where p.id = p_target;
  if not coalesce(blur, false) then return true; end if;
  return exists (select 1 from public.matches m
                 where m.user_a = least(me, p_target) and m.user_b = greatest(me, p_target)
                   and m.status = 'mutual')
      or exists (select 1 from public.family_links f
                 where f.status = 'active' and f.guardian_id = me and f.member_id = p_target);
end;
$$;

-- Batch helper for the server: which of these people may I see / see photos of?
create or replace function public.profile_access(p_ids uuid[])
returns table (user_id uuid, can_view boolean, photos_visible boolean)
language sql
stable
security definer
set search_path = public
as $$
  select id, public.can_view_profile(id), public.can_view_photos(id)
  from unnest(p_ids) as id;
$$;

grant execute on function public.can_view_profile(uuid) to authenticated;
grant execute on function public.can_view_photos(uuid)  to authenticated;
grant execute on function public.profile_access(uuid[]) to authenticated;

-- --- profiles: raw rows are owner/admin only ---------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
using (id = (select auth.uid()) or public.is_admin());

-- --- profile_cards: the ONLY way to read someone else's profile --------------
-- Runs with the view owner's rights (bypasses profiles RLS) but filters every
-- row through can_view_profile(). No DOB (age only), no full name, no
-- religion/caste, no workplace, orientation/gender history only on opt-in.
drop view if exists public.profile_cards;
create view public.profile_cards as
select
  p.id,
  p.display_name,
  case when p.date_of_birth is null then null
       else date_part('year', age(p.date_of_birth))::int end           as age,
  public.public_gender(p.gender, i.show_gender_history_publicly)       as gender,
  case when p.gender = 'self_describe' then p.gender_self_describe end as gender_self_describe,
  case when coalesce(i.show_gender_history_publicly, false)
       then i.gender_history end                                       as gender_history,
  case when coalesce(i.show_orientation_publicly, false)
       then i.orientation::text end                                    as orientation,
  p.pronouns,
  p.pronouns_custom,
  p.bio,
  p.interests,
  p.city,
  p.profession,
  p.education,
  p.diet,
  p.height_cm,
  p.relationship_intent,
  p.marriage_timeline,
  p.kids,
  p.no_dowry_pledge,
  p.managed_by,
  p.is_demo,
  p.last_active_at,
  exists (select 1 from public.verifications v
          where v.user_id = p.id and v.status = 'verified')            as is_verified
from public.profiles p
left join public.identity i on i.user_id = p.id
where public.can_view_profile(p.id);

revoke all on public.profile_cards from anon;
grant select on public.profile_cards to authenticated;

comment on view public.profile_cards is
  'Safe public projection of profiles, filtered by can_view_profile(). Use this for anyone but yourself.';

-- --- photos -----------------------------------------------------------------
drop policy if exists photos_select_visible on public.photos;
create policy photos_select_visible on public.photos for select to authenticated
using (public.can_view_photos(user_id));

-- --- messages: only the moderated server route writes ------------------------
drop policy if exists messages_insert on public.messages;

create or replace function public.enforce_message_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  st conversation_status;
  a uuid;
  b uuid;
begin
  select c.status, m.user_a, m.user_b into st, a, b
  from public.conversations c
  join public.matches m on m.id = c.match_id
  where c.id = new.conversation_id;

  if st is null then
    raise exception 'Conversation not found.' using errcode = 'check_violation';
  end if;
  if new.sender_id not in (a, b) then
    raise exception 'You are not part of this conversation.' using errcode = 'check_violation';
  end if;
  if st <> 'active' then
    raise exception 'This conversation has been closed.' using errcode = 'check_violation';
  end if;
  if public.is_blocked_pair(a, b) then
    raise exception 'You can no longer message this person.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_enforce_rules on public.messages;
create trigger messages_enforce_rules
  before insert on public.messages
  for each row execute function public.enforce_message_rules();

-- --- match_candidates v2 -----------------------------------------------------
create or replace function public.match_candidates(p_user uuid, p_limit int default 20)
returns table (candidate_id uuid, distance double precision)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me       public.profiles%rowtype;
  my_pref  public.preferences%rowtype;
  my_emb   vector(384);
begin
  -- Service role (auth.uid() is null) may ask for anyone; users only for themselves.
  if auth.uid() is not null and auth.uid() <> p_user and not public.is_admin() then
    raise exception 'not allowed';
  end if;

  select * into me from public.profiles where id = p_user;
  if me.id is null then return; end if;
  select * into my_pref from public.preferences where user_id = p_user;
  if my_pref.user_id is null then return; end if;
  select profile_embedding into my_emb from public.embeddings where user_id = p_user;

  -- Computed in a subquery: the OUT column is also named "distance", and a bare
  -- ORDER BY distance would resolve to that (NULL) plpgsql variable.
  return query
  select q.cid, q.dist
  from (
  select c.id as cid,
         case
           when my_emb is not null and e.profile_embedding is not null
             then (e.profile_embedding <=> my_emb)
           else null
         end as dist,
         exists (select 1 from public.interactions i3
                 where i3.actor_id = c.id and i3.target_id = p_user and i3.type = 'like') as liked_me,
         c.created_at as joined
  from public.profiles c
  join public.preferences cp on cp.user_id = c.id
  left join public.embeddings e on e.user_id = c.id
  where c.id <> p_user
    and c.is_discoverable
    and c.onboarding_completed
    and c.date_of_birth is not null
    and me.date_of_birth is not null
    and not public.is_blocked_pair(p_user, c.id)
    -- don't re-show someone I've already liked/passed
    and not exists (select 1 from public.interactions i
                    where i.actor_id = p_user and i.target_id = c.id)
    -- people who said "we're together" leave discovery (both directions)
    and not exists (select 1 from public.matches m
                    where m.is_couple and (m.user_a in (c.id, p_user) or m.user_b in (c.id, p_user)))
    -- mutual gender/orientation compatibility (inclusive)
    and public.gender_matches(me.gender, cp.interested_in)
    and public.gender_matches(c.gender, my_pref.interested_in)
    -- age within both ranges
    and date_part('year', age(c.date_of_birth))::int between my_pref.age_min and my_pref.age_max
    and date_part('year', age(me.date_of_birth))::int between cp.age_min and cp.age_max
    -- relationship intent (each side's acceptable list, if set)
    and (cardinality(my_pref.acceptable_intents) = 0
         or c.relationship_intent = any (my_pref.acceptable_intents))
    and (cardinality(cp.acceptable_intents) = 0
         or me.relationship_intent = any (cp.acceptable_intents))
    -- timeline (F5): never pair "marriage-urgent" with "just exploring"
    and not (
      (coalesce(my_pref.timeline_overlap_required, true)
       or coalesce(cp.timeline_overlap_required, true))
      and (
        (me.marriage_timeline = 'within_1_year' and c.marriage_timeline = 'exploring')
        or (me.marriage_timeline = 'exploring' and c.marriage_timeline = 'within_1_year')
      )
    )
    -- kids (F6)
    and not (
      (coalesce(my_pref.kids_is_dealbreaker, false)
       or coalesce(cp.kids_is_dealbreaker, false))
      and (
        (me.kids = 'want' and c.kids = 'childfree')
        or (me.kids = 'childfree' and c.kids = 'want')
      )
    )
    -- discreet mode: visible only to people they have already liked
    and (not c.discreet_mode
         or exists (select 1 from public.interactions i2
                    where i2.actor_id = c.id and i2.target_id = p_user and i2.type = 'like'))
    -- hide from my city / my workplace
    and not (c.hide_from_city and c.city is not null and me.city is not null
             and lower(trim(c.city)) = lower(trim(me.city)))
    and not (c.hide_from_employer and c.workplace is not null and me.workplace is not null
             and lower(trim(c.workplace)) = lower(trim(me.workplace)))
  ) q
  -- People who already liked me first, so the fan-out never cuts them off.
  order by q.liked_me desc, q.dist asc nulls last, q.joined desc
  limit p_limit;
end;
$$;

-- --- like / pass now mark the daily suggestion acted -------------------------
create or replace function public.register_like(p_target uuid)
returns table (matched boolean, match_id uuid)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  me        uuid := auth.uid();
  m_id      uuid;
  is_mutual boolean := false;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if me = p_target then raise exception 'cannot like yourself'; end if;
  if not public.can_view_profile(p_target) then raise exception 'This profile is not available.'; end if;

  insert into public.interactions (actor_id, target_id, type)
  values (me, p_target, 'like')
  on conflict (actor_id, target_id) do update set type = 'like', created_at = now();

  update public.daily_suggestions set acted = true, seen = true
  where user_id = me and candidate_id = p_target;

  if exists (select 1 from public.interactions i
             where i.actor_id = p_target and i.target_id = me and i.type = 'like') then
    is_mutual := true;
    insert into public.matches (user_a, user_b, status, matched_on)
    values (least(me, p_target), greatest(me, p_target), 'mutual', current_date)
    on conflict (user_a, user_b) do update set status = 'mutual'
    returning id into m_id;

    insert into public.conversations (match_id) values (m_id)
    on conflict (match_id) do nothing;
  end if;

  return query select is_mutual, m_id;
end;
$$;

create or replace function public.register_pass(p_target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  insert into public.interactions (actor_id, target_id, type)
  values (me, p_target, 'pass')
  on conflict (actor_id, target_id) do update set type = 'pass', created_at = now();
  update public.daily_suggestions set acted = true, seen = true
  where user_id = me and candidate_id = p_target;
end;
$$;

-- Undo a pass (real apps call this "rewind").
create or replace function public.undo_pass(p_target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  delete from public.interactions
  where actor_id = me and target_id = p_target and type = 'pass';
  update public.daily_suggestions set acted = false
  where user_id = me and candidate_id = p_target;
end;
$$;

-- People who liked me and whom I haven't answered yet ("Likes you").
create or replace function public.likes_received()
returns table (user_id uuid, liked_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select i.actor_id, i.created_at
  from public.interactions i
  join public.profiles p on p.id = i.actor_id
  where i.target_id = auth.uid()
    and i.type = 'like'
    and p.is_discoverable
    and not public.is_blocked_pair(auth.uid(), i.actor_id)
    and not exists (select 1 from public.interactions mine
                    where mine.actor_id = auth.uid() and mine.target_id = i.actor_id)
  order by i.created_at desc;
$$;

-- Cheap "last active" heartbeat (at most one write per 5 minutes).
create or replace function public.touch_activity()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set last_active_at = now()
  where id = auth.uid()
    and (last_active_at is null or last_active_at < now() - interval '5 minutes');
$$;

grant execute on function public.undo_pass(uuid)   to authenticated;
grant execute on function public.likes_received()  to authenticated;
grant execute on function public.touch_activity()  to authenticated;
grant execute on function public.register_like(uuid) to authenticated;
grant execute on function public.register_pass(uuid) to authenticated;
grant execute on function public.match_candidates(uuid, int) to authenticated, service_role;
