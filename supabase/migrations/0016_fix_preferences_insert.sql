-- ============================================================================
-- MULTILEVEL — 0016: fix user_preferences INSERT policy
-- ============================================================================
-- Onboarding completion upserts user_preferences (INSERT ... ON CONFLICT DO
-- UPDATE). 0004 only created SELECT and UPDATE policies for this table, so
-- Postgres evaluated the proposed row against a non-existent INSERT policy
-- and rejected every onboarding completion with an RLS violation, even
-- though the handle_new_user trigger had already created the row.
-- This migration adds the missing INSERT policy (idempotent).

drop policy if exists "user_preferences_insert_own" on public.user_preferences;

create policy "user_preferences_insert_own" on public.user_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()) or public.is_admin());
