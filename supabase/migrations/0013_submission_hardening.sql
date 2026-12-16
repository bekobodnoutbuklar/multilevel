-- ============================================================================
-- MULTILEVEL — 0013: submission hardening
-- ============================================================================
-- Writing submissions and speaking recordings drive manual evaluation queues,
-- planner evidence and (later) results. Students must not be able to forge
-- submission status, word counts, evaluator-facing timestamps or recording
-- metadata by calling PostgREST directly.
--
-- Reads stay owner-scoped through the existing SELECT policies. All writes now
-- flow through server actions / trusted RPCs that verify ownership first and
-- write with the service role. The browser still uploads audio bytes straight
-- to the private `recordings` bucket under its own uid folder; the server only
-- registers a row after confirming the object exists.

revoke all on public.writing_submissions from anon, authenticated;
revoke all on public.speaking_recordings from anon, authenticated;

grant select on public.writing_submissions to authenticated;
grant select on public.speaking_recordings to authenticated;

drop policy if exists "writing_submissions_insert_own" on public.writing_submissions;
drop policy if exists "writing_submissions_update_own" on public.writing_submissions;
drop policy if exists "speaking_recordings_insert_own" on public.speaking_recordings;

-- Explicitly keep feedback read-only for students as well (defence in depth if
-- default table privileges are ever re-granted by the platform).
revoke insert, update, delete on public.writing_feedback from anon, authenticated;
revoke insert, update, delete on public.speaking_feedback from anon, authenticated;
grant select on public.writing_feedback to authenticated;
grant select on public.speaking_feedback to authenticated;

-- Helpful indexes for the manual evaluation queues and history pages.
create index if not exists writing_submissions_task_user_idx
  on public.writing_submissions (task_id, user_id, created_at desc);
create index if not exists speaking_recordings_prompt_user_idx
  on public.speaking_recordings (prompt_id, user_id, created_at desc);

-- At most one editable practice draft per student and task. Submitted and
-- returned work is immutable; revising it always creates a new submission with
-- `revision_of` pointing at the earlier attempt. Diagnostic drafts are excluded
-- because they are managed by the diagnostic workflow.
create unique index if not exists writing_submissions_one_active_draft_idx
  on public.writing_submissions (user_id, task_id)
  where status = 'draft' and diagnostic_attempt_id is null;
