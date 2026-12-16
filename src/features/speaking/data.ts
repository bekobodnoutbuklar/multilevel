import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';
import type {
  SpeakingFeedback,
  SpeakingPrompt,
  SpeakingRecording,
  SubmissionStatus,
} from '@/types/domain';

export interface SpeakingRecordingView {
  recording: SpeakingRecording;
  feedback: SpeakingFeedback | null;
  /** Short-lived signed URL for the owner's private audio, when requested. */
  playbackUrl: string | null;
}

export interface SpeakingPromptSummary {
  prompt: SpeakingPrompt;
  recordingsCount: number;
  latestRecording: SpeakingRecording | null;
  latestFeedback: SpeakingFeedback | null;
  pendingCount: number;
}

export interface SpeakingWorkspaceData {
  prompt: SpeakingPrompt;
  /** Practice recordings for this prompt (diagnostic ones excluded), newest first. */
  recordings: SpeakingRecordingView[];
}

export interface SpeakingRubricInfo {
  code: string;
  name_uz: string;
  name_en: string;
  max_band: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PENDING_STATUSES: SubmissionStatus[] = ['submitted', 'under_review'];
const RECORDINGS_BUCKET = 'recordings';
const PLAYBACK_URL_TTL_SECONDS = 60 * 60;

export async function listSpeakingPrompts(
  supabase: SupabaseClient<Database>,
): Promise<SpeakingPrompt[]> {
  const { data, error } = await supabase
    .from('speaking_prompts')
    .select('*')
    .eq('status', 'published')
    .eq('is_diagnostic', false)
    .order('created_at', { ascending: true });

  if (error) return [];
  return (data ?? []) as unknown as SpeakingPrompt[];
}

export async function getSpeakingPrompt(
  supabase: SupabaseClient<Database>,
  promptId: string,
): Promise<SpeakingPrompt | null> {
  if (!UUID_PATTERN.test(promptId)) return null;
  const { data, error } = await supabase
    .from('speaking_prompts')
    .select('*')
    .eq('id', promptId)
    .eq('status', 'published')
    .eq('is_diagnostic', false)
    .maybeSingle();

  if (error || !data) return null;
  return data as unknown as SpeakingPrompt;
}

/**
 * Loads the student's own practice recordings (diagnostic ones excluded) with
 * their human feedback. RLS scopes both tables to the owner; explicit filters
 * keep the intent clear. When `withPlayback` is true, short-lived signed URLs
 * are minted for the owner's private objects so they can replay their answers.
 */
async function loadPracticeRecordings(
  supabase: SupabaseClient<Database>,
  userId: string,
  options: { promptId?: string; withPlayback?: boolean } = {},
): Promise<SpeakingRecordingView[]> {
  const query = supabase
    .from('speaking_recordings')
    .select('*')
    .eq('user_id', userId)
    .is('diagnostic_attempt_id', null);
  const scoped = options.promptId ? query.eq('prompt_id', options.promptId) : query;

  const { data: recordingData, error: recordingError } = await scoped
    .order('created_at', { ascending: false })
    .limit(300);
  if (recordingError) return [];

  const recordings = (recordingData ?? []) as unknown as SpeakingRecording[];
  if (recordings.length === 0) return [];

  const recordingIds = recordings.map((recording) => recording.id);
  const { data: feedbackData } = await supabase
    .from('speaking_feedback')
    .select('*')
    .eq('user_id', userId)
    .in('recording_id', recordingIds);

  const feedbackByRecording = new Map<string, SpeakingFeedback>();
  for (const row of (feedbackData ?? []) as unknown as SpeakingFeedback[]) {
    feedbackByRecording.set(row.recording_id, row);
  }

  const playbackById = new Map<string, string | null>();
  if (options.withPlayback) {
    await Promise.all(
      recordings.map(async (recording) => {
        try {
          const { data: signed, error: signError } = await supabase.storage
            .from(RECORDINGS_BUCKET)
            .createSignedUrl(recording.storage_path, PLAYBACK_URL_TTL_SECONDS);
          playbackById.set(recording.id, signError ? null : (signed?.signedUrl ?? null));
        } catch {
          playbackById.set(recording.id, null);
        }
      }),
    );
  }

  return recordings.map((recording) => ({
    recording,
    feedback: feedbackByRecording.get(recording.id) ?? null,
    playbackUrl: playbackById.get(recording.id) ?? null,
  }));
}

/** Published non-diagnostic speaking prompts enriched with the student's progress. */
export async function listSpeakingPromptsWithProgress(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SpeakingPromptSummary[]> {
  const [prompts, views] = await Promise.all([
    listSpeakingPrompts(supabase),
    loadPracticeRecordings(supabase, userId),
  ]);
  if (prompts.length === 0) return [];

  const byPrompt = new Map<string, SpeakingRecordingView[]>();
  for (const view of views) {
    const list = byPrompt.get(view.recording.prompt_id) ?? [];
    list.push(view);
    byPrompt.set(view.recording.prompt_id, list);
  }

  return prompts.map((prompt) => {
    const promptViews = byPrompt.get(prompt.id) ?? [];
    const latest = promptViews[0] ?? null;
    return {
      prompt,
      recordingsCount: promptViews.length,
      latestRecording: latest?.recording ?? null,
      latestFeedback: latest?.feedback ?? null,
      pendingCount: promptViews.filter((view) =>
        PENDING_STATUSES.includes(view.recording.status),
      ).length,
    };
  });
}

/** Workspace payload for one practice prompt (prompt + recordings + feedback). */
export async function getSpeakingWorkspaceData(
  supabase: SupabaseClient<Database>,
  userId: string,
  promptId: string,
): Promise<SpeakingWorkspaceData | null> {
  const prompt = await getSpeakingPrompt(supabase, promptId);
  if (!prompt) return null;

  const recordings = await loadPracticeRecordings(supabase, userId, {
    promptId: prompt.id,
    withPlayback: true,
  });

  return { prompt, recordings };
}

/** Active speaking rubric criteria (used to label evaluator feedback). */
export async function loadSpeakingRubrics(
  supabase: SupabaseClient<Database>,
): Promise<SpeakingRubricInfo[]> {
  const { data, error } = await supabase
    .from('assessment_rubrics')
    .select('code, name_uz, name_en, max_band')
    .eq('skill', 'speaking')
    .eq('is_active', true);

  if (error) return [];
  return (data ?? []) as unknown as SpeakingRubricInfo[];
}
