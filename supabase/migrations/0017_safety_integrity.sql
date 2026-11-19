-- ============================================================================
-- 0017 — Trust & safety integrity (Phase 14A)
-- ============================================================================
-- Audit findings fixed here:
--   * photo owners could clear their own NSFW flag (is_blurred) via RLS
--   * users could insert a verification row with status 'verified' (fake badge)
--   * user reports were stored but never reached the admin queue
-- ============================================================================

-- --- Photos: moderation flags are set by the server only ---------------------
create or replace function public.guard_photo_moderation()
returns trigger
language plpgsql
as $$
begin
  -- auth.uid() is null for the service role (moderation pipeline).
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.is_blurred := false;
      new.nsfw_checked := false;
    else
      new.is_blurred := old.is_blurred;
      new.nsfw_checked := old.nsfw_checked;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists photos_guard_moderation on public.photos;
create trigger photos_guard_moderation
  before insert or update on public.photos
  for each row execute function public.guard_photo_moderation();

-- --- Verifications: always start pending ------------------------------------
alter table public.verifications add column if not exists selfie_path text;
alter table public.verifications add column if not exists note text;

create or replace function public.guard_verification()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.status := 'pending';
    new.score := null;
    new.reviewed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists verifications_guard on public.verifications;
create trigger verifications_guard
  before insert on public.verifications
  for each row execute function public.guard_verification();

-- One open request at a time.
create unique index if not exists verifications_one_pending
  on public.verifications (user_id) where status = 'pending';

-- --- Reports → admin queue (+ auto-pause on repeated reports) ----------------
create or replace function public.route_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  distinct_reporters integer;
  lbl moderation_label;
begin
  new.status := 'open';

  lbl := case new.reason
           when 'dowry_demand' then 'dowry'
           when 'scam' then 'scam'
           when 'harassment' then 'toxicity'
           when 'hate_speech' then 'toxicity'
           when 'nudity' then 'nsfw'
           when 'underage' then 'underage'
           else 'other'
         end::moderation_label;

  insert into public.moderation_queue (target_type, target_id, user_id, label, payload)
  values (
    case when new.message_id is not null then 'message' else 'profile' end::moderation_target_type,
    coalesce(new.message_id, new.reported_user_id),
    new.reported_user_id,
    lbl,
    jsonb_build_object('source', 'user_report', 'report_id', new.id,
                       'reason', new.reason, 'details', new.details)
  );

  -- Three different people reporting the same person pauses their discovery
  -- until a moderator reviews it (they keep existing chats).
  if new.reported_user_id is not null then
    select count(distinct r.reporter_id) + 1 into distinct_reporters
    from public.reports r
    where r.reported_user_id = new.reported_user_id
      and r.reporter_id <> new.reporter_id
      and r.status in ('open', 'reviewing');
    if distinct_reporters >= 3 then
      update public.profiles set is_discoverable = false where id = new.reported_user_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reports_route on public.reports;
create trigger reports_route
  before insert on public.reports
  for each row execute function public.route_report();

-- Admins resolve verification requests from the queue.
create or replace function public.review_verification(p_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update public.verifications
    set status = case when p_approve then 'verified' else 'rejected' end::verification_status,
        reviewed_at = now()
    where id = p_id;
end;
$$;

grant execute on function public.review_verification(uuid, boolean) to authenticated;
