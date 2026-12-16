-- ============================================================================
-- MULTILEVEL — 0001: extensions, enums, helper types
-- ============================================================================
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('student', 'admin');

create type public.cefr_level as enum ('A1', 'A2', 'B1', 'B2', 'C1', 'C2');

create type public.skill as enum ('reading', 'listening', 'writing', 'speaking');

create type public.personality_mode as enum ('kind', 'serious', 'cheerful');

-- Lifecycle shared by diagnostics, mock attempts and submissions.
create type public.assessment_status as enum (
  'draft',
  'in_progress',
  'submitted',
  'auto_scored',
  'awaiting_review',
  'reviewed',
  'expired'
);

create type public.plan_task_status as enum ('pending', 'in_progress', 'completed', 'skipped');

create type public.activity_type as enum (
  'reading',
  'listening',
  'writing',
  'speaking',
  'vocabulary_new',
  'vocabulary_review',
  'revision',
  'mock_exam'
);

create type public.question_type as enum (
  'multiple_choice',
  'true_false_not_given',
  'matching',
  'gap_fill',
  'short_answer'
);

create type public.content_status as enum ('draft', 'published', 'archived');

create type public.attempt_status as enum ('in_progress', 'submitted', 'expired', 'graded');

create type public.submission_status as enum ('draft', 'submitted', 'under_review', 'reviewed', 'returned');

create type public.vocab_rating as enum ('again', 'hard', 'good', 'easy');

create type public.vocab_state as enum ('new', 'learning', 'review', 'mastered', 'suspended');

create type public.vocab_source_type as enum (
  'library',
  'article',
  'podcast',
  'mock_exam',
  'manual'
);

create type public.material_type as enum ('article', 'podcast');

create type public.material_input as enum ('paste', 'pdf', 'docx', 'txt', 'audio');

create type public.material_status as enum ('active', 'flagged', 'removed');

create type public.exam_type as enum ('reading', 'listening', 'writing', 'speaking', 'full');

create type public.notification_type as enum (
  'system',
  'evaluation',
  'schedule',
  'streak',
  'achievement'
);

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Role helpers. SECURITY DEFINER so RLS policies can read user_roles without
-- recursive policy evaluation.
-- ---------------------------------------------------------------------------
set check_function_bodies = off;

create or replace function public.is_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = 'admin'
  );
$$;

set check_function_bodies = on;

revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to authenticated, service_role;
