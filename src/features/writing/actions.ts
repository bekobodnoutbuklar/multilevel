'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { hasServiceRole } from '@/lib/config/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { countWords } from '@/lib/utils/text';

/**
 * Writing practice server actions.
 *
 * `writing_submissions` is read-only for students at the database level (0013):
 * these actions verify ownership and task eligibility explicitly and then write
 * with the service-role client. Word counts, submission status and timestamps
 * are always computed on the server; client-supplied values are never trusted.
 */

export type WritingActionError =
  | 'invalid'
  | 'config'
  | 'not_found'
  | 'not_draft'
  | 'invalid_revision'
  | 'empty'
  | 'too_short'
  | 'too_long'
  | 'failed';

export interface WritingActionInput {
  taskId: string;
  /** Existing draft id, when autosaving or submitting a draft already created. */
  submissionId?: string;
  /** Evaluated/returned submission being revised (only when creating a new draft). */
  revisionOf?: string;
  content: string;
  timeSpentSeconds?: number;
}

export interface WritingDraftResult {
  ok: boolean;
  error?: WritingActionError;
  submissionId?: string;
  wordCount?: number;
  savedAt?: string;
}

export interface WritingSubmitResult {
  ok: boolean;
  error?: WritingActionError;
  submissionId?: string;
  wordCount?: number;
  alreadySubmitted?: boolean;
}

const writingInputSchema = z.object({
  taskId: z.string().uuid(),
  submissionId: z.string().uuid().optional(),
  revisionOf: z.string().uuid().optional(),
  content: z.string().max(60_000),
  timeSpentSeconds: z.number().finite().min(0).max(86_400).optional(),
});

interface PracticeTaskRow {
  id: string;
  min_words: number;
  max_words: number;
  time_limit_minutes: number;
  status: string;
  is_diagnostic: boolean;
}

interface SubmissionGuardRow {
  id: string;
  user_id: string;
  task_id: string;
  diagnostic_attempt_id: string | null;
  status: string;
}

interface SubmissionStatusRow {
  status: string;
}

/** Statuses that already sit in the evaluator queue (idempotent resubmit). */
const QUEUED_STATUSES = ['submitted', 'under_review', 'reviewed'];

const GUARD_COLUMNS = 'id, user_id, task_id, diagnostic_attempt_id, status';

function clampTimeSpent(value: number | undefined, task: PracticeTaskRow): number {
  const limitMinutes = Math.max(0, Number(task.time_limit_minutes) || 0);
  const maxSeconds = limitMinutes > 0 ? limitMinutes * 60 : 86_400;
  const rounded = Math.round(Number.isFinite(value) ? (value as number) : 0);
  return Math.min(maxSeconds, Math.max(0, rounded));
}

function isPracticeOwner(
  row: SubmissionGuardRow,
  userId: string,
  taskId: string,
): boolean {
  return row.user_id === userId && row.task_id === taskId && row.diagnostic_attempt_id === null;
}

function isRevisionEligible(
  row: SubmissionGuardRow,
  userId: string,
  taskId: string,
): boolean {
  return (
    isPracticeOwner(row, userId, taskId) &&
    (row.status === 'reviewed' || row.status === 'returned')
  );
}

function revalidateWritingPaths(taskId: string): void {
  const paths = ['/writing', `/writing/${taskId}`, '/dashboard', '/plan', '/results', '/analytics'];
  for (const path of paths) revalidatePath(path);
}

async function loadPracticeTask(
  admin: ReturnType<typeof createAdminClient>,
  taskId: string,
): Promise<{ task?: PracticeTaskRow; error?: WritingActionError }> {
  const { data, error } = await admin
    .from('writing_tasks')
    .select('id, min_words, max_words, time_limit_minutes, status, is_diagnostic')
    .eq('id', taskId)
    .eq('status', 'published')
    .eq('is_diagnostic', false)
    .maybeSingle();

  if (error) return { error: 'failed' };
  if (!data) return { error: 'not_found' };
  return { task: data as unknown as PracticeTaskRow };
}

async function loadSubmissionGuard(
  admin: ReturnType<typeof createAdminClient>,
  submissionId: string,
): Promise<{ row?: SubmissionGuardRow; error?: WritingActionError }> {
  const { data, error } = await admin
    .from('writing_submissions')
    .select(GUARD_COLUMNS)
    .eq('id', submissionId)
    .maybeSingle();

  if (error) return { error: 'failed' };
  if (!data) return { error: 'not_found' };
  return { row: data as unknown as SubmissionGuardRow };
}

// ---------------------------------------------------------------------------
// Autosave a practice draft
// ---------------------------------------------------------------------------

/**
 * Creates or updates the student's single editable practice draft for a task.
 *
 * - Only own practice drafts (`diagnostic_attempt_id is null`) can be updated;
 *   submitted and returned submissions are immutable.
 * - `revision_of` may point only at the student's own evaluated/returned
 *   attempt on the same task.
 * - Word count and elapsed time are recomputed/clamped on the server.
 * - The first successful call returns the new `submissionId`; repeated calls
 *   with the same id simply update the draft. Without an id the existing draft
 *   is reused, so concurrent tabs cannot create duplicates.
 */
export async function saveWritingDraftAction(
  input: WritingActionInput,
): Promise<WritingDraftResult> {
  const session = await requireStudent();
  const parsed = writingInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  if (!hasServiceRole()) return { ok: false, error: 'config' };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'config' };
  }

  const { taskId, submissionId, revisionOf, content } = parsed.data;
  const wordCount = countWords(content);

  const taskResult = await loadPracticeTask(admin, taskId);
  if (!taskResult.task) return { ok: false, error: taskResult.error ?? 'not_found' };
  const task = taskResult.task;

  const timeSpentSeconds = clampTimeSpent(parsed.data.timeSpentSeconds, task);
  const nowIso = new Date().toISOString();

  const updateDraft = async (id: string): Promise<WritingDraftResult> => {
    const { data, error } = await admin
      .from('writing_submissions')
      .update({
        content,
        word_count: wordCount,
        time_spent_seconds: timeSpentSeconds,
      })
      .eq('id', id)
      .eq('user_id', session.userId)
      .eq('task_id', taskId)
      .is('diagnostic_attempt_id', null)
      .eq('status', 'draft')
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, error: 'failed' };
    if (!data) return { ok: false, error: 'not_draft' };
    return {
      ok: true,
      submissionId: (data as { id: string }).id,
      wordCount,
      savedAt: nowIso,
    };
  };

  if (submissionId) {
    const guard = await loadSubmissionGuard(admin, submissionId);
    if (!guard.row) return { ok: false, error: guard.error ?? 'not_found' };
    if (!isPracticeOwner(guard.row, session.userId, taskId)) {
      return { ok: false, error: 'not_found' };
    }
    if (guard.row.status !== 'draft') return { ok: false, error: 'not_draft' };
    return updateDraft(submissionId);
  }

  if (revisionOf) {
    const guard = await loadSubmissionGuard(admin, revisionOf);
    if (!guard.row) return { ok: false, error: 'invalid_revision' };
    if (!isRevisionEligible(guard.row, session.userId, taskId)) {
      return { ok: false, error: 'invalid_revision' };
    }
  }

  // Reuse an existing active draft (stale tab, double click, parallel request).
  const { data: existingDraft, error: existingDraftError } = await admin
    .from('writing_submissions')
    .select('id')
    .eq('user_id', session.userId)
    .eq('task_id', taskId)
    .is('diagnostic_attempt_id', null)
    .eq('status', 'draft')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingDraftError) return { ok: false, error: 'failed' };
  if (existingDraft) {
    return updateDraft((existingDraft as { id: string }).id);
  }

  const { data: inserted, error: insertError } = await admin
    .from('writing_submissions')
    .insert({
      user_id: session.userId,
      task_id: taskId,
      diagnostic_attempt_id: null,
      content,
      word_count: wordCount,
      time_spent_seconds: timeSpentSeconds,
      status: 'draft',
      revision_of: revisionOf ?? null,
    })
    .select('id')
    .maybeSingle();

  if (insertError) {
    // Unique active-draft index race: another request created the draft first.
    const { data: retry, error: retryError } = await admin
      .from('writing_submissions')
      .select('id')
      .eq('user_id', session.userId)
      .eq('task_id', taskId)
      .is('diagnostic_attempt_id', null)
      .eq('status', 'draft')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (retryError) return { ok: false, error: 'failed' };
    if (retry) return updateDraft((retry as { id: string }).id);
    return { ok: false, error: 'failed' };
  }

  if (!inserted) return { ok: false, error: 'failed' };
  return {
    ok: true,
    submissionId: (inserted as { id: string }).id,
    wordCount,
    savedAt: nowIso,
  };
}

// ---------------------------------------------------------------------------
// Submit a practice draft for manual evaluation
// ---------------------------------------------------------------------------

type SubmitFields = {
  content: string;
  word_count: number;
  time_spent_seconds: number;
  status: 'submitted';
  submitted_at: string;
};

/**
 * Submits the student's practice text for human evaluation.
 *
 * - Enforces the task's min/max word limits using the server-side word count;
 *   the submitted content is stored in the same transaction-like step.
 * - A submitted submission is immutable. Calling again with an already queued
 *   id is idempotent and never rewrites the stored text.
 * - `revision_of` is validated against the student's own evaluated/returned
 *   attempt on the same task.
 */
export async function submitWritingAction(
  input: WritingActionInput,
): Promise<WritingSubmitResult> {
  const session = await requireStudent();
  const parsed = writingInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  if (!hasServiceRole()) return { ok: false, error: 'config' };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'config' };
  }

  const { taskId, submissionId, revisionOf, content } = parsed.data;
  const wordCount = countWords(content);

  const taskResult = await loadPracticeTask(admin, taskId);
  if (!taskResult.task) return { ok: false, error: taskResult.error ?? 'not_found' };
  const task = taskResult.task;

  if (wordCount === 0) return { ok: false, error: 'empty' };
  if (wordCount < Number(task.min_words)) return { ok: false, error: 'too_short' };
  if (wordCount > Number(task.max_words)) return { ok: false, error: 'too_long' };

  const timeSpentSeconds = clampTimeSpent(parsed.data.timeSpentSeconds, task);
  const nowIso = new Date().toISOString();
  const submitFields: SubmitFields = {
    content,
    word_count: wordCount,
    time_spent_seconds: timeSpentSeconds,
    status: 'submitted',
    submitted_at: nowIso,
  };

  const succeed = (id: string, alreadySubmitted: boolean): WritingSubmitResult => {
    revalidateWritingPaths(taskId);
    return { ok: true, submissionId: id, wordCount, alreadySubmitted };
  };

  if (submissionId) {
    const guard = await loadSubmissionGuard(admin, submissionId);
    if (!guard.row) return { ok: false, error: guard.error ?? 'not_found' };
    if (!isPracticeOwner(guard.row, session.userId, taskId)) {
      return { ok: false, error: 'not_found' };
    }
    // Idempotent: a repeated click must not overwrite what was submitted.
    if (QUEUED_STATUSES.includes(guard.row.status)) {
      return { ok: true, submissionId, wordCount, alreadySubmitted: true };
    }
    if (guard.row.status !== 'draft') return { ok: false, error: 'not_draft' };

    const { data: updated, error: updateError } = await admin
      .from('writing_submissions')
      .update(submitFields)
      .eq('id', submissionId)
      .eq('user_id', session.userId)
      .eq('task_id', taskId)
      .eq('status', 'draft')
      .is('diagnostic_attempt_id', null)
      .select('id')
      .maybeSingle();
    if (updateError) return { ok: false, error: 'failed' };
    if (updated) return succeed(submissionId, false);

    // Lost a race with another submit request: report idempotent success when
    // the row has meanwhile entered the evaluator queue.
    const { data: reload } = await admin
      .from('writing_submissions')
      .select('status')
      .eq('id', submissionId)
      .eq('user_id', session.userId)
      .maybeSingle();
    const status = (reload as SubmissionStatusRow | null)?.status;
    if (status && QUEUED_STATUSES.includes(status)) {
      return succeed(submissionId, true);
    }
    return { ok: false, error: 'not_draft' };
  }

  if (revisionOf) {
    const guard = await loadSubmissionGuard(admin, revisionOf);
    if (!guard.row) return { ok: false, error: 'invalid_revision' };
    if (!isRevisionEligible(guard.row, session.userId, taskId)) {
      return { ok: false, error: 'invalid_revision' };
    }
  }

  // Reuse the active draft of this task when the client did not send an id.
  const { data: existingDraft, error: existingDraftError } = await admin
    .from('writing_submissions')
    .select('id')
    .eq('user_id', session.userId)
    .eq('task_id', taskId)
    .is('diagnostic_attempt_id', null)
    .eq('status', 'draft')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingDraftError) return { ok: false, error: 'failed' };

  if (existingDraft) {
    const draftId = (existingDraft as { id: string }).id;
    const { data: updated, error: updateError } = await admin
      .from('writing_submissions')
      .update(submitFields)
      .eq('id', draftId)
      .eq('user_id', session.userId)
      .eq('task_id', taskId)
      .eq('status', 'draft')
      .is('diagnostic_attempt_id', null)
      .select('id')
      .maybeSingle();
    if (updateError) return { ok: false, error: 'failed' };
    if (updated) return succeed(draftId, false);

    // Concurrent request already submitted this draft.
    return succeed(draftId, true);
  }

  const { data: inserted, error: insertError } = await admin
    .from('writing_submissions')
    .insert({
      user_id: session.userId,
      task_id: taskId,
      diagnostic_attempt_id: null,
      content,
      word_count: wordCount,
      time_spent_seconds: timeSpentSeconds,
      status: 'submitted',
      submitted_at: nowIso,
      revision_of: revisionOf ?? null,
    })
    .select('id')
    .maybeSingle();
  if (insertError || !inserted) return { ok: false, error: 'failed' };

  return succeed((inserted as { id: string }).id, false);
}
