'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { requireOnboarded } from '@/lib/auth/session';
import { hasServiceRole } from '@/lib/config/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { translate } from '@/lib/i18n';
import { countWords } from '@/lib/utils/text';
import {
  diagnosticAnswerSchema,
  diagnosticSpeakingSchema,
  diagnosticSubmitSchema,
  diagnosticWritingSchema,
} from '@/lib/validation/diagnostic';

export interface DiagnosticActionResult {
  error?: string;
  ok?: boolean;
  savedAt?: string;
  wordCount?: number;
}

interface AttemptRow {
  id: string;
  status: string;
  expires_at: string | null;
}

interface QuestionRow {
  id: string;
  points: number;
  passage_id?: string;
  material_id?: string;
}

interface SubmissionRow {
  id: string;
  status: string;
  word_count: number;
}

const EXPIRY_GRACE_MS = 45_000;

function expired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return Date.parse(expiresAt) + EXPIRY_GRACE_MS < Date.now();
}

async function loadAttempt(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  attemptId: string,
  userId: string,
): Promise<{ attempt?: AttemptRow; error?: string }> {
  const { data } = await supabase
    .from('diagnostic_attempts')
    .select('id, status, expires_at')
    .eq('id', attemptId)
    .eq('user_id', userId)
    .maybeSingle();

  const attempt = data as unknown as AttemptRow | null;
  if (!attempt) return { error: translate('errors.forbidden') };
  if (attempt.status !== 'in_progress') return { error: translate('diagnostic.alreadyCompleted') };
  if (expired(attempt.expires_at)) return { error: translate('diagnostic.attemptExpired') };
  return { attempt };
}

/**
 * Creates or resumes the single active diagnostic attempt and makes sure one
 * answer placeholder exists per reading/listening question. Placeholders give
 * the scorer a correct denominator even when a student skips a question.
 */
export async function startDiagnosticAction(): Promise<void> {
  const session = await requireOnboarded();
  const supabase = await createServerSupabaseClient();

  const { data: rawId, error } = await supabase.rpc('start_diagnostic_attempt', {});
  if (error) redirect('/diagnostic?error=start');

  const attemptId = rawId as unknown as string;

  const [{ data: passages }, { data: materials }] = await Promise.all([
    supabase.from('reading_passages').select('id').eq('is_diagnostic', true).eq('status', 'published'),
    supabase.from('listening_materials').select('id').eq('is_diagnostic', true).eq('status', 'published'),
  ]);

  const passageIds = ((passages ?? []) as Array<{ id: string }>).map((row) => row.id);
  const materialIds = ((materials ?? []) as Array<{ id: string }>).map((row) => row.id);

  const [readingResult, listeningResult] = await Promise.all([
    passageIds.length
      ? supabase.from('reading_questions').select('id, points').in('passage_id', passageIds)
      : Promise.resolve({ data: [] as QuestionRow[] }),
    materialIds.length
      ? supabase.from('listening_questions').select('id, points').in('material_id', materialIds)
      : Promise.resolve({ data: [] as QuestionRow[] }),
  ]);

  const rows = [
    ...(((readingResult.data ?? []) as QuestionRow[]).map((question) => ({
      attempt_id: attemptId,
      user_id: session.userId,
      skill: 'reading',
      content_id: question.id,
      selected_option_ids: [],
      points: 0,
      max_points: question.points,
    }))),
    ...(((listeningResult.data ?? []) as QuestionRow[]).map((question) => ({
      attempt_id: attemptId,
      user_id: session.userId,
      skill: 'listening',
      content_id: question.id,
      selected_option_ids: [],
      points: 0,
      max_points: question.points,
    }))),
  ];

  if (rows.length > 0) {
    await supabase
      .from('diagnostic_answers')
      .upsert(rows, { onConflict: 'attempt_id,skill,content_id', ignoreDuplicates: true });
  }

  redirect('/diagnostic/test');
}

export async function saveDiagnosticAnswerAction(
  input: unknown,
): Promise<DiagnosticActionResult> {
  const session = await requireOnboarded();
  const parsed = diagnosticAnswerSchema.safeParse(input);
  if (!parsed.success) return { error: translate('errors.validationError') };

  const data = parsed.data;
  const supabase = await createServerSupabaseClient();
  const { error: attemptError } = await loadAttempt(supabase, data.attemptId, session.userId);
  if (attemptError) return { error: attemptError };

  const isReading = data.skill === 'reading';
  const { data: questionData } = await supabase
    .from(isReading ? 'reading_questions' : 'listening_questions')
    .select(isReading ? 'id, points, passage_id' : 'id, points, material_id')
    .eq('id', data.questionId)
    .maybeSingle();

  const question = questionData as unknown as QuestionRow | null;
  if (!question) return { error: translate('errors.validationError') };

  const parentId = isReading ? question.passage_id : question.material_id;
  if (!parentId) return { error: translate('errors.validationError') };

  const { data: parentData } = await supabase
    .from(isReading ? 'reading_passages' : 'listening_materials')
    .select('id')
    .eq('id', parentId)
    .eq('is_diagnostic', true)
    .eq('status', 'published')
    .maybeSingle();

  if (!parentData) return { error: translate('errors.validationError') };

  const { error } = await supabase.from('diagnostic_answers').upsert(
    {
      attempt_id: data.attemptId,
      user_id: session.userId,
      skill: data.skill,
      content_id: data.questionId,
      selected_option_ids: data.selectedOptionIds,
      answer_text: data.answerText.trim() ? data.answerText.trim() : null,
    },
    { onConflict: 'attempt_id,skill,content_id' },
  );

  if (error) return { error: translate('errors.generic') };
  return { ok: true, savedAt: new Date().toISOString() };
}

async function upsertWriting(
  input: {
    attemptId: string;
    content: string;
    timeSpentSeconds: number;
  },
  userId: string,
): Promise<{ submission?: SubmissionRow; error?: string }> {
  if (!hasServiceRole()) return { error: translate('errors.generic') };
  const admin = createAdminClient();

  // Callers already verified that the attempt belongs to `userId` and is still
  // in progress (loadAttempt / submitDiagnosticAction).
  const { data: existingData } = await admin
    .from('writing_submissions')
    .select('id, status, word_count')
    .eq('diagnostic_attempt_id', input.attemptId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const existing = existingData as unknown as SubmissionRow | null;
  if (existing && !['draft', 'returned'].includes(existing.status)) {
    return { error: translate('errors.validationError') };
  }

  const wordCount = countWords(input.content);
  if (existing) {
    const { data, error } = await admin
      .from('writing_submissions')
      .update({
        content: input.content,
        word_count: wordCount,
        time_spent_seconds: input.timeSpentSeconds,
      })
      .eq('id', existing.id)
      .eq('user_id', userId)
      .eq('diagnostic_attempt_id', input.attemptId)
      .select('id, status, word_count')
      .maybeSingle();
    if (error) return { error: translate('errors.generic') };
    return { submission: data as unknown as SubmissionRow };
  }

  const { data: taskData } = await admin
    .from('writing_tasks')
    .select('id')
    .eq('is_diagnostic', true)
    .eq('status', 'published')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  const task = taskData as unknown as { id: string } | null;
  if (!task) return { error: translate('diagnostic.noContent') };

  const { data, error } = await admin
    .from('writing_submissions')
    .insert({
      user_id: userId,
      task_id: task.id,
      diagnostic_attempt_id: input.attemptId,
      content: input.content,
      word_count: wordCount,
      time_spent_seconds: input.timeSpentSeconds,
      status: 'draft',
    })
    .select('id, status, word_count')
    .maybeSingle();

  if (error) return { error: translate('errors.generic') };
  return { submission: data as unknown as SubmissionRow };
}

export async function saveDiagnosticWritingAction(
  input: unknown,
): Promise<DiagnosticActionResult> {
  const session = await requireOnboarded();
  const parsed = diagnosticWritingSchema.safeParse(input);
  if (!parsed.success) return { error: translate('errors.validationError') };

  const supabase = await createServerSupabaseClient();
  const { error: attemptError } = await loadAttempt(
    supabase,
    parsed.data.attemptId,
    session.userId,
  );
  if (attemptError) return { error: attemptError };

  const { submission, error } = await upsertWriting(parsed.data, session.userId);
  if (error) return { error };

  return {
    ok: true,
    savedAt: new Date().toISOString(),
    wordCount: submission?.word_count ?? 0,
  };
}

export async function registerSpeakingRecordingAction(
  input: unknown,
): Promise<DiagnosticActionResult> {
  const session = await requireOnboarded();
  const parsed = diagnosticSpeakingSchema.safeParse(input);
  if (!parsed.success) return { error: translate('errors.validationError') };

  const data = parsed.data;
  const supabase = await createServerSupabaseClient();
  const { error: attemptError } = await loadAttempt(supabase, data.attemptId, session.userId);
  if (attemptError) return { error: attemptError };

  if (!data.storagePath.startsWith(`${session.userId}/`)) {
    return { error: translate('errors.forbidden') };
  }

  const { data: prompt } = await supabase
    .from('speaking_prompts')
    .select('id')
    .eq('id', data.promptId)
    .eq('is_diagnostic', true)
    .eq('status', 'published')
    .maybeSingle();

  if (!prompt) return { error: translate('errors.validationError') };

  // Confirms the object exists and belongs to the caller before a row is written.
  const { error: storageError } = await supabase.storage
    .from('recordings')
    .createSignedUrl(data.storagePath, 60);

  if (storageError) return { error: translate('diagnostic.uploadFailed') };
  if (!hasServiceRole()) return { error: translate('errors.generic') };

  // The write uses the service role because speaking_recordings is read-only
  // for students; ownership was verified above via the user-scoped attempt,
  // the prompt lookup and the signed URL of the object under the caller's uid.
  const admin = createAdminClient();
  const { error } = await admin.from('speaking_recordings').insert({
    user_id: session.userId,
    prompt_id: data.promptId,
    diagnostic_attempt_id: data.attemptId,
    storage_path: data.storagePath,
    mime_type: data.mimeType,
    size_bytes: data.sizeBytes,
    duration_seconds: data.durationSeconds,
    status: 'submitted',
    submitted_at: new Date().toISOString(),
  });

  if (error) return { error: translate('errors.generic') };
  return { ok: true, savedAt: new Date().toISOString() };
}

export async function submitDiagnosticAction(
  input: unknown,
): Promise<DiagnosticActionResult> {
  const session = await requireOnboarded();
  const parsed = diagnosticSubmitSchema.safeParse(input);
  if (!parsed.success) return { error: translate('errors.validationError') };

  const data = parsed.data;
  const supabase = await createServerSupabaseClient();

  const { data: attemptData } = await supabase
    .from('diagnostic_attempts')
    .select('id, status, expires_at')
    .eq('id', data.attemptId)
    .eq('user_id', session.userId)
    .maybeSingle();

  const attempt = attemptData as unknown as AttemptRow | null;
  if (!attempt) return { error: translate('errors.forbidden') };
  if (attempt.status !== 'in_progress') return { error: translate('diagnostic.alreadyCompleted') };
  if (expired(attempt.expires_at)) return { error: translate('diagnostic.attemptExpired') };

  if (typeof data.writingText === 'string') {
    const { error } = await upsertWriting(
      {
        attemptId: data.attemptId,
        content: data.writingText,
        timeSpentSeconds: data.timeSpentSeconds ?? 0,
      },
      session.userId,
    );
    if (error) return { error };
  }

  const [
    { data: taskData },
    { data: submissionData },
    { data: recordingData },
    { data: answerData },
  ] = await Promise.all([
    supabase
      .from('writing_tasks')
      .select('id, min_words')
      .eq('is_diagnostic', true)
      .eq('status', 'published')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('writing_submissions')
      .select('id, status, word_count')
      .eq('diagnostic_attempt_id', data.attemptId)
      .eq('user_id', session.userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('speaking_recordings')
      .select('id')
      .eq('diagnostic_attempt_id', data.attemptId)
      .eq('user_id', session.userId)
      .eq('status', 'submitted')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('diagnostic_answers')
      .select('skill, selected_option_ids, answer_text')
      .eq('attempt_id', data.attemptId),
  ]);

  const task = taskData as unknown as { id: string; min_words: number } | null;
  const submission = submissionData as unknown as SubmissionRow | null;

  const answers = (answerData ?? []) as Array<{
    skill: string;
    selected_option_ids: string[] | null;
    answer_text: string | null;
  }>;

  const answeredReading = answers.some(
    (row) =>
      row.skill === 'reading' &&
      ((row.selected_option_ids?.length ?? 0) > 0 || Boolean(row.answer_text?.trim())),
  );
  const answeredListening = answers.some(
    (row) =>
      row.skill === 'listening' &&
      ((row.selected_option_ids?.length ?? 0) > 0 || Boolean(row.answer_text?.trim())),
  );

  if (!submission || !submission.word_count) {
    return { error: translate('diagnostic.writingRequired') };
  }

  if (task && submission.word_count < task.min_words) {
    return {
      error: `Yozma javob kamida ${task.min_words} so‘zdan iborat bo‘lishi kerak (hozir ${submission.word_count}).`,
    };
  }

  if (!recordingData) {
    return { error: 'Gapirish bo‘limida ovoz yozib, yuklang.' };
  }

  if (!answeredReading || !answeredListening) {
    return { error: translate('diagnostic.answersRequired') };
  }

  if (submission.status === 'draft' || submission.status === 'returned') {
    if (!hasServiceRole()) return { error: translate('errors.generic') };
    const admin = createAdminClient();
    const { error: updateError } = await admin
      .from('writing_submissions')
      .update({ status: 'submitted', submitted_at: new Date().toISOString() })
      .eq('id', submission.id)
      .eq('user_id', session.userId)
      .eq('diagnostic_attempt_id', data.attemptId);
    if (updateError) return { error: translate('errors.generic') };
  }

  const { error: finalizeError } = await supabase.rpc('finalize_diagnostic', {
    p_attempt_id: data.attemptId,
  });

  if (finalizeError) {
    if (finalizeError.message.toLowerCase().includes('time limit')) {
      return { error: translate('diagnostic.attemptExpired') };
    }
    return { error: translate('errors.generic') };
  }

  revalidatePath('/diagnostic');
  revalidatePath('/dashboard');
  redirect('/diagnostic?submitted=1');
}
