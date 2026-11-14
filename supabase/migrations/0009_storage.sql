-- ============================================================================
-- 0009 — Storage bucket for profile photos
-- ============================================================================
-- Private bucket. Each user owns the folder named after their uid:
--   photos/<user_id>/<filename>
-- Owner has full CRUD on their folder; display uses signed URLs.
-- Broader read access for match cards is added in Phase 5 (via signed URLs
-- generated server-side with the service role).
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

-- Owner can read their own files.
create policy "photos_owner_select"
on storage.objects for select to authenticated
using (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Owner can upload into their own folder.
create policy "photos_owner_insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Owner can replace their own files.
create policy "photos_owner_update"
on storage.objects for update to authenticated
using (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Owner can delete their own files.
create policy "photos_owner_delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
