-- ============================================================================
-- MULTILEVEL — 0012: vocabulary workflow hardening
-- ============================================================================
-- Spaced-repetition scheduling is computed in TypeScript (src/lib/vocabulary/sm2.ts)
-- by server actions that run with the service role after an explicit ownership
-- and eligibility check. Students therefore only need SELECT access on their own
-- vocabulary progress; direct INSERT/UPDATE/DELETE from the browser is revoked.
-- This prevents a client from forging intervals, marks or review counts.

revoke all on public.student_vocabulary from anon, authenticated;
revoke all on public.vocabulary_reviews from anon, authenticated;
revoke all on public.vocabulary_daily_assignments from anon, authenticated;
revoke all on public.vocabulary_sources from anon, authenticated;

grant select on public.student_vocabulary to authenticated;
grant select on public.vocabulary_reviews to authenticated;
grant select on public.vocabulary_daily_assignments to authenticated;
grant select on public.vocabulary_sources to authenticated;

-- Personal words created by one student must never leak into another student's
-- library or daily batch. Global (seed / administrator) words keep the default.
alter table public.vocabulary_words
  add column if not exists visibility text not null default 'global'
  check (visibility in ('global', 'personal'));

create index if not exists vocabulary_words_visibility_idx
  on public.vocabulary_words (visibility, cefr_level);

drop policy if exists "vocabulary_words_read" on public.vocabulary_words;
create policy "vocabulary_words_read" on public.vocabulary_words
  for select to authenticated
  using (
    visibility = 'global'
    or created_by = (select auth.uid())
    or public.is_admin()
  );

-- Replace permissive "for all" policies with read-only ownership policies.
drop policy if exists "student_vocabulary_all_own" on public.student_vocabulary;
drop policy if exists "vocabulary_reviews_insert_own" on public.vocabulary_reviews;
drop policy if exists "vocabulary_assignments_all_own" on public.vocabulary_daily_assignments;
drop policy if exists "vocabulary_sources_insert_own" on public.vocabulary_sources;
drop policy if exists "vocabulary_sources_delete_own" on public.vocabulary_sources;

create policy "student_vocabulary_select_own" on public.student_vocabulary
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "vocabulary_assignments_select_own" on public.vocabulary_daily_assignments
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- vocabulary_reviews_select_own (from 0004) and vocabulary_sources_select remain
-- in force for reads. All writes flow through server actions / RPCs.

-- Explicit "batch prepared" marker. Without it an empty batch (zero eligible new
-- words and zero due reviews) would be indistinguishable from "not prepared yet".
create table if not exists public.vocabulary_daily_batches (
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, assigned_date)
);

alter table public.vocabulary_daily_batches enable row level security;

revoke all on public.vocabulary_daily_batches from anon, authenticated;
grant select on public.vocabulary_daily_batches to authenticated;

create policy "vocabulary_batches_select_own" on public.vocabulary_daily_batches
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- Helpful index for the daily batch eligibility query: "has this student ever
-- received this word as new?".
create index if not exists vocabulary_daily_assignments_user_kind_word_idx
  on public.vocabulary_daily_assignments (user_id, kind, word_id);

-- Planner and vocabulary configuration (priority weights, time limits, daily
-- vocabulary targets, SM-2 parameters) must be readable by signed-in students
-- so the user-scoped client sees real settings instead of silently falling
-- back to defaults. Writes remain restricted to administrators by the
-- "system_settings_admin" policy.
drop policy if exists "system_settings_read_authenticated" on public.system_settings;
create policy "system_settings_read_authenticated" on public.system_settings
  for select to authenticated
  using (true);
