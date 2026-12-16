-- ============================================================================
-- MULTILEVEL — 0005: Storage buckets and object policies
-- All student files are private. Access is granted per-object by folder:
--   materials/<user_id>/...    private student documents
--   recordings/<user_id>/...   private speaking recordings
--   audio/...                  published listening library audio (public read)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('materials', 'materials', false, 15728640, array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ]),
  ('recordings', 'recordings', false, 26214400, array[
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a'
  ]),
  ('audio', 'audio', true, 52428800, array[
    'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/x-m4a', 'audio/ogg'
  ])
on conflict (id) do nothing;

-- Helper: first path segment must be the owner's uid.
create or replace function public.storage_owner_folder(object_name text)
returns text
language sql
immutable
as $$
  select split_part(object_name, '/', 1);
$$;

-- materials: owner-only
create policy "materials_owner_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'materials'
    and public.storage_owner_folder(name) = (select auth.uid())::text
  );

create policy "materials_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'materials'
    and public.storage_owner_folder(name) = (select auth.uid())::text
  );

create policy "materials_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'materials'
    and public.storage_owner_folder(name) = (select auth.uid())::text
  );

-- recordings: owner-only read/write; admins may read for evaluation
create policy "recordings_owner_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recordings'
    and (
      public.storage_owner_folder(name) = (select auth.uid())::text
      or public.is_admin()
    )
  );

create policy "recordings_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'recordings'
    and public.storage_owner_folder(name) = (select auth.uid())::text
  );

-- audio: public read, admin write
create policy "audio_public_read" on storage.objects
  for select to public
  using (bucket_id = 'audio');

create policy "audio_admin_write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'audio' and public.is_admin());

create policy "audio_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'audio' and public.is_admin())
  with check (bucket_id = 'audio' and public.is_admin());
