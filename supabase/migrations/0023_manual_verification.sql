-- ============================================================================
-- 0023 — Manual (admin-reviewed) identity verification
-- ============================================================================
-- Replaces the automatic Aadhaar Secure-QR decision with a human one:
--   * the user uploads their Aadhaar document + a selfie  -> status 'pending'
--   * an admin reviews both and approves or rejects
--   * approval sets profiles.aadhaar_verified, which unlocks chat / calls
--     (the gate in enforce_message_rules, migration 0020, is unchanged).
-- On a decision the uploaded document + selfie are deleted immediately
-- (handled in the admin route); only the result + reason remain.
-- ============================================================================

-- A submission now has a 'pending' state while it waits for review.
alter type public.aadhaar_check_status add value if not exists 'pending';

-- --- admin approves a pending submission -> user becomes verified ------------
create or replace function public.admin_approve_verification(p_check uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare c public.aadhaar_checks%rowtype;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select * into c from public.aadhaar_checks where id = p_check;
  if c.id is null then raise exception 'submission not found'; end if;

  update public.profiles
    set aadhaar_verified = true, aadhaar_verified_at = now()
    where id = c.user_id;

  update public.aadhaar_checks
    set status = 'verified', fail_reason = null,
        purged = true, extracted = null, doc_path = null, selfie_path = null,
        purge_at = now()
    where id = p_check;

  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), 'approve_verification', 'user', c.user_id,
          jsonb_build_object('check_id', p_check));
end;
$$;

-- --- admin rejects a submission -> stays unverified, reason recorded ---------
create or replace function public.admin_reject_verification(p_check uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare c public.aadhaar_checks%rowtype;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select * into c from public.aadhaar_checks where id = p_check;
  if c.id is null then raise exception 'submission not found'; end if;

  update public.profiles
    set aadhaar_verified = false, aadhaar_verified_at = null
    where id = c.user_id;

  update public.aadhaar_checks
    set status = 'rejected', fail_reason = coalesce(nullif(p_reason, ''), 'rejected'),
        purged = true, extracted = null, doc_path = null, selfie_path = null,
        purge_at = now()
    where id = p_check;

  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), 'reject_verification', 'user', c.user_id,
          jsonb_build_object('check_id', p_check, 'reason', p_reason));
end;
$$;

grant execute on function public.admin_approve_verification(uuid) to authenticated;
grant execute on function public.admin_reject_verification(uuid, text) to authenticated;
