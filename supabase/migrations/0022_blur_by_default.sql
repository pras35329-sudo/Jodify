-- 0022_blur_by_default.sql
-- Blur photos until a mutual match is the platform's intended behaviour:
-- people connect on values/compatibility first, and the face is revealed only
-- after both sides opt in by matching. This removes appearance-first judgement
-- (the "swiping burnout" barrier) and protects women and LGBTQ+ users from
-- being recognised before they choose to be seen.
--
-- The gate itself lives in can_view_photos() (migration 0014); here we only
-- change the per-user toggle so it is ON by default and on for existing users.

alter table public.profiles
  alter column photo_blur_until_match set default true;

-- Backfill everyone who pre-dates this change.
update public.profiles
  set photo_blur_until_match = true
  where photo_blur_until_match is distinct from true;
