-- ============================================================================
-- 0010 — Matching engine v1: candidate generation + like/pass RPCs
-- ============================================================================
-- These functions are SECURITY DEFINER because they must read *other users'*
-- private preferences/embeddings to apply reciprocal hard filters — something
-- a normal session cannot do under RLS. They expose only ids + a distance,
-- never the private rows themselves.
-- ============================================================================

-- --- Hard filters (SQL) + pgvector candidate ordering -----------------------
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
  select * into me from public.profiles where id = p_user;
  if me.id is null then return; end if;
  select * into my_pref from public.preferences where user_id = p_user;
  select profile_embedding into my_emb from public.embeddings where user_id = p_user;

  return query
  select c.id,
         case
           when my_emb is not null and e.profile_embedding is not null
             then (e.profile_embedding <=> my_emb)
           else null
         end as distance
  from public.profiles c
  join public.preferences cp on cp.user_id = c.id
  left join public.embeddings e on e.user_id = c.id
  where c.id <> p_user
    and c.is_discoverable
    and c.onboarding_completed
    and c.date_of_birth is not null
    and me.date_of_birth is not null
    -- not blocked in either direction
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = p_user and b.blocked_id = c.id)
         or (b.blocker_id = c.id and b.blocked_id = p_user)
    )
    -- don't re-show someone I've already liked/passed
    and not exists (
      select 1 from public.interactions i
      where i.actor_id = p_user and i.target_id = c.id
    )
    -- mutual gender/orientation compatibility (F: inclusive)
    and me.gender = any (cp.interested_in)
    and c.gender  = any (my_pref.interested_in)
    -- age within both people's ranges (reciprocal)
    and date_part('year', age(c.date_of_birth))::int between my_pref.age_min and my_pref.age_max
    and date_part('year', age(me.date_of_birth))::int between cp.age_min and cp.age_max
    -- timeline (F5): never pair "marriage-urgent" with "just exploring"
    and not (
      (coalesce(my_pref.timeline_overlap_required, true)
       or coalesce(cp.timeline_overlap_required, true))
      and (
        (me.marriage_timeline = 'within_1_year' and c.marriage_timeline = 'exploring')
        or (me.marriage_timeline = 'exploring' and c.marriage_timeline = 'within_1_year')
      )
    )
    -- kids (F6): if either flags it a dealbreaker, block want <-> childfree
    and not (
      (coalesce(my_pref.kids_is_dealbreaker, false)
       or coalesce(cp.kids_is_dealbreaker, false))
      and (
        (me.kids = 'want' and c.kids = 'childfree')
        or (me.kids = 'childfree' and c.kids = 'want')
      )
    )
  order by distance asc nulls last, c.created_at desc
  limit p_limit;
end;
$$;

comment on function public.match_candidates is
  'Hard filters + pgvector candidate generation. Returns candidate ids (+cosine distance).';

-- --- Like → detect mutual → create match + conversation ---------------------
create or replace function public.register_like(p_target uuid)
returns table (matched boolean, match_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  me        uuid := auth.uid();
  a         uuid;
  b         uuid;
  m_id      uuid;
  is_mutual boolean := false;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if me = p_target then raise exception 'cannot like yourself'; end if;

  insert into public.interactions (actor_id, target_id, type)
  values (me, p_target, 'like')
  on conflict (actor_id, target_id) do update set type = 'like';

  if exists (
    select 1 from public.interactions i
    where i.actor_id = p_target and i.target_id = me and i.type = 'like'
  ) then
    is_mutual := true;
    a := least(me, p_target);
    b := greatest(me, p_target);
    insert into public.matches (user_a, user_b, status, matched_on)
    values (a, b, 'mutual', current_date)
    on conflict (user_a, user_b) do update set status = 'mutual'
    returning id into m_id;

    insert into public.conversations (match_id)
    values (m_id)
    on conflict (match_id) do nothing;
  end if;

  return query select is_mutual, m_id;
end;
$$;

comment on function public.register_like is
  'Records a like as the caller; on mutual like, creates the match + conversation.';

-- --- Pass -------------------------------------------------------------------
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
  on conflict (actor_id, target_id) do update set type = 'pass';
end;
$$;

-- Make the like/pass RPCs callable from the browser session (RLS-safe inside).
grant execute on function public.register_like(uuid) to authenticated;
grant execute on function public.register_pass(uuid) to authenticated;
grant execute on function public.match_candidates(uuid, int) to authenticated, service_role;
