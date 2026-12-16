import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';
import type { SubmissionStatus, WritingFeedback, WritingSubmission, WritingTask } from '@/types/domain';

export interface WritingSubmissionView {
  submission: WritingSubmission;
  feedback: WritingFeedback | null;
}

export interface WritingTaskSummary {
  task: WritingTask;
  /** Editable practice draft, if one exists. */
  activeDraft: WritingSubmission | null;
  /** Most recent attempt that has left the draft state. */
  latestSubmission: WritingSubmission | null;
  /** Feedback attached to `latestSubmission`, when reviewed. */
  latestFeedback: WritingFeedback | null;
  /** Number of non-draft attempts on this task. */
  submissionCount: number;
  /** Attempts waiting for a human evaluator. */
  pendingCount: number;
}

export interface WritingWorkspaceData {
  task: WritingTask;
  /** All practice submissions for this task, newest first. */
  submissions: WritingSubmissionView[];
  activeDraft: WritingSubmission | null;
}

export interface WritingRubricInfo {
  code: string;
  name_uz: string;
  name_en: string;
  max_band: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PENDING_STATUSES: SubmissionStatus[] = ['submitted', 'under_review'];

/**
 * Practice tasks only: diagnostic tasks are served inside the diagnostic
 * workflow and must never appear in the self-study writing workspace.
 */
export async function listWritingTasks(supabase: SupabaseClient<Database>): Promise<WritingTask[]> {
  const { data, error } = await supabase
    .from('writing_tasks')
    .select('*')
    .eq('status', 'published')
    .eq('is_diagnostic', false)
    .order('created_at', { ascending: true });

  if (error) return [];
  return (data ?? []) as unknown as WritingTask[];
}

export async function getWritingTask(
  supabase: SupabaseClient<Database>,
  taskId: string,
): Promise<WritingTask | null> {
  if (!UUID_PATTERN.test(taskId)) return null;
  const { data, error } = await supabase
    .from('writing_tasks')
    .select('*')
    .eq('id', taskId)
    .eq('status', 'published')
    .eq('is_diagnostic', false)
    .maybeSingle();

  if (error || !data) return null;
  return data as unknown as WritingTask;
}

/**
 * Loads the student's own practice submissions (diagnostic submissions are
 * excluded) and joins their feedback rows. RLS scopes both tables to the owner;
 * the explicit filters keep the intent clear and guard against future changes.
 */
async function loadPracticeSubmissions(
  supabase: SupabaseClient<Database>,
  userId: string,
  taskId?: string,
): Promise<WritingSubmissionView[]> {
  const query = supabase
    .from('writing_submissions')
    .select('*')
    .eq('user_id', userId)
    .is('diagnostic_attempt_id', null);
  const scoped = taskId ? query.eq('task_id', taskId) : query;

  const { data: submissionData, error: submissionError } = await scoped
    .order('created_at', { ascending: false })
    .limit(500);
  if (submissionError) return [];

  const submissions = (submissionData ?? []) as unknown as WritingSubmission[];
  if (submissions.length === 0) return [];

  const submissionIds = submissions.map((submission) => submission.id);
  const { data: feedbackData } = await supabase
    .from('writing_feedback')
    .select('*')
    .eq('user_id', userId)
    .in('submission_id', submissionIds);

  const feedbackBySubmission = new Map<string, WritingFeedback>();
  for (const row of (feedbackData ?? []) as unknown as WritingFeedback[]) {
    feedbackBySubmission.set(row.submission_id, row);
  }

  return submissions.map((submission) => ({
    submission,
    feedback: feedbackBySubmission.get(submission.id) ?? null,
  }));
}

function pickActiveDraft(views: WritingSubmissionView[]): WritingSubmission | null {
  const drafts = views
    .filter((view) => view.submission.status === 'draft')
    .sort((a, b) => Date.parse(b.submission.updated_at) - Date.parse(a.submission.updated_at));
  return drafts[0]?.submission ?? null;
}

/** Published non-diagnostic writing tasks enriched with the student's progress. */
export async function listWritingTasksWithProgress(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<WritingTaskSummary[]> {
  const [tasks, views] = await Promise.all([
    listWritingTasks(supabase),
    loadPracticeSubmissions(supabase, userId),
  ]);
  if (tasks.length === 0) return [];

  const byTask = new Map<string, WritingSubmissionView[]>();
  for (const view of views) {
    const list = byTask.get(view.submission.task_id) ?? [];
    list.push(view);
    byTask.set(view.submission.task_id, list);
  }

  return tasks.map((task) => {
    const taskViews = byTask.get(task.id) ?? [];
    const activeDraft = pickActiveDraft(taskViews);
    const finished = taskViews
      .filter((view) => view.submission.status !== 'draft')
      .sort((a, b) => {
        const aTime = Date.parse(a.submission.submitted_at ?? a.submission.created_at);
        const bTime = Date.parse(b.submission.submitted_at ?? b.submission.created_at);
        return bTime - aTime;
      });
    const latest = finished[0] ?? null;

    return {
      task,
      activeDraft,
      latestSubmission: latest?.submission ?? null,
      latestFeedback: latest?.feedback ?? null,
      submissionCount: finished.length,
      pendingCount: finished.filter((view) =>
        PENDING_STATUSES.includes(view.submission.status),
      ).length,
    };
  });
}

/** Full workspace payload for one practice task (task, submissions, feedback). */
export async function getWritingWorkspaceData(
  supabase: SupabaseClient<Database>,
  userId: string,
  taskId: string,
): Promise<WritingWorkspaceData | null> {
  const task = await getWritingTask(supabase, taskId);
  if (!task) return null;

  const submissions = await loadPracticeSubmissions(supabase, userId, task.id);
  return {
    task,
    submissions,
    activeDraft: pickActiveDraft(submissions),
  };
}

/** Active writing rubric criteria (used to label evaluator feedback). */
export async function loadWritingRubrics(
  supabase: SupabaseClient<Database>,
): Promise<WritingRubricInfo[]> {
  const { data, error } = await supabase
    .from('assessment_rubrics')
    .select('code, name_uz, name_en, max_band')
    .eq('skill', 'writing')
    .eq('is_active', true);

  if (error) return [];
  return (data ?? []) as unknown as WritingRubricInfo[];
}
