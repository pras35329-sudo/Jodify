-- ============================================================================
-- 0016 — Couple Mode consent + lock down matches (Phase 14A)
-- ============================================================================
-- Before: matches_update let either participant update ANY column, so one
-- person could (a) mark "we're together" alone — which now removes BOTH people
-- from discovery — or (b) rewrite user_a/user_b to forge a match with a
-- stranger and unlock their profile, photos and chat. Matches are now changed
-- only through SECURITY DEFINER functions.
-- ============================================================================

drop policy if exists matches_update on public.matches;

alter table public.matches
  add column if not exists couple_requested_by uuid references public.profiles (id) on delete set null;

-- "We're together" needs both people (F16). First call records the request;
-- the other person's call confirms it.
create or replace function public.request_couple(p_match uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  m  public.matches%rowtype;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into m from public.matches where id = p_match;
  if m.id is null or me not in (m.user_a, m.user_b) then raise exception 'not your match'; end if;
  if m.status <> 'mutual' then raise exception 'This match is no longer active.'; end if;
  if m.is_couple then return 'together'; end if;

  if m.couple_requested_by is null then
    update public.matches set couple_requested_by = me, updated_at = now() where id = p_match;
    return 'requested';
  elsif m.couple_requested_by = me then
    return 'waiting';
  else
    update public.matches
      set is_couple = true, couple_since = current_date, couple_requested_by = null, updated_at = now()
      where id = p_match;
    return 'together';
  end if;
end;
$$;

-- Either person can withdraw a request or end Couple Mode (no consent needed to leave).
create or replace function public.end_couple(p_match uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  update public.matches
    set is_couple = false, couple_since = null, couple_requested_by = null, updated_at = now()
    where id = p_match and me in (user_a, user_b);
end;
$$;

grant execute on function public.request_couple(uuid) to authenticated;
grant execute on function public.end_couple(uuid) to authenticated;

-- One check-in per person per month (keeps the trend honest).
delete from public.couple_checkins a
using public.couple_checkins b
where a.match_id = b.match_id and a.author_id = b.author_id
  and a.period_month = b.period_month and a.created_at < b.created_at;

create unique index if not exists couple_checkins_one_per_month
  on public.couple_checkins (match_id, author_id, period_month);

drop policy if exists couple_checkins_update on public.couple_checkins;
create policy couple_checkins_update on public.couple_checkins for update to authenticated
using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
