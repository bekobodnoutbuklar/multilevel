import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { DiagnosticRunner } from '@/features/diagnostic/components/diagnostic-runner';
import { mapQuestions } from '@/features/diagnostic/mappers';
import type {
  DiagnosticAnswerValue,
  ListeningSectionView,
  ReadingSectionView,
  SpeakingSectionView,
  WritingSectionView,
} from '@/features/diagnostic/types';
import { requireOnboarded } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Diagnostika — test',
};

export default async function DiagnosticTestPage() {
  const session = await requireOnboarded();

  if (session.profile.diagnostic_completed_at) redirect('/diagnostic');

  const supabase = await createServerSupabaseClient();

  const { data: attemptData } = await supabase
    .from('diagnostic_attempts')
    .select('id, expires_at, status')
    .eq('user_id', session.userId)
    .eq('status', 'in_progress')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const attempt = attemptData as unknown as { id: string; expires_at: string | null } | null;
  if (!attempt) redirect('/diagnostic');

  const [passageResult, materialResult, taskResult, promptResult, answersResult] =
    await Promise.all([
      supabase
        .from('reading_passages')
        .select('id, title, excerpt, body, cefr_level, estimated_minutes')
        .eq('is_diagnostic', true)
        .eq('status', 'published')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('listening_materials')
        .select('id, title, description, audio_url, transcript, allow_transcript')
        .eq('is_diagnostic', true)
        .eq('status', 'published')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('writing_tasks')
        .select('id, title, prompt, instructions, min_words, max_words, time_limit_minutes')
        .eq('is_diagnostic', true)
        .eq('status', 'published')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('speaking_prompts')
        .select('id, title, prompt, instructions, preparation_seconds, speaking_seconds')
        .eq('is_diagnostic', true)
        .eq('status', 'published')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('diagnostic_answers')
        .select('content_id, skill, selected_option_ids, answer_text')
        .eq('attempt_id', attempt.id),
    ]);

  const passage = passageResult.data as unknown as
    | {
        id: string;
        title: string;
        excerpt: string | null;
        body: string;
        cefr_level: string;
        estimated_minutes: number;
      }
    | null;
  const material = materialResult.data as unknown as
    | {
        id: string;
        title: string;
        description: string | null;
        audio_url: string | null;
        transcript: string | null;
        allow_transcript: boolean;
      }
    | null;
  const task = taskResult.data as unknown as
    | {
        id: string;
        title: string;
        prompt: string;
        instructions: string | null;
        min_words: number;
        max_words: number;
        time_limit_minutes: number;
      }
    | null;
  const prompt = promptResult.data as unknown as
    | {
        id: string;
        title: string;
        prompt: string;
        instructions: string | null;
        preparation_seconds: number;
        speaking_seconds: number;
      }
    | null;

  if (!passage || !material || !task || !prompt) redirect('/diagnostic');

  const [{ data: readingRows }, { data: listeningRows }, { data: writingRow }, { data: recordingRow }] =
    await Promise.all([
      supabase
        .from('reading_questions')
        .select('id, prompt, question_type, options, points, sort_order')
        .eq('passage_id', passage.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('listening_questions')
        .select('id, prompt, question_type, options, points, sort_order')
        .eq('material_id', material.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('writing_submissions')
        .select('content, word_count')
        .eq('diagnostic_attempt_id', attempt.id)
        .eq('user_id', session.userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('speaking_recordings')
        .select('storage_path')
        .eq('diagnostic_attempt_id', attempt.id)
        .eq('user_id', session.userId)
        .eq('status', 'submitted')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const reading: ReadingSectionView = {
    title: passage.title,
    excerpt: passage.excerpt,
    body: passage.body,
    level: passage.cefr_level,
    estimatedMinutes: passage.estimated_minutes,
    questions: mapQuestions(readingRows),
  };

  const listening: ListeningSectionView = {
    title: material.title,
    description: material.description,
    audioUrl: material.audio_url,
    transcript: material.transcript,
    allowTranscript: material.allow_transcript,
    questions: mapQuestions(listeningRows),
  };

  const writing: WritingSectionView = {
    id: task.id,
    title: task.title,
    prompt: task.prompt,
    instructions: task.instructions,
    minWords: task.min_words,
    maxWords: task.max_words,
    timeLimitMinutes: task.time_limit_minutes,
  };

  const speaking: SpeakingSectionView = {
    id: prompt.id,
    title: prompt.title,
    prompt: prompt.prompt,
    instructions: prompt.instructions,
    preparationSeconds: prompt.preparation_seconds,
    speakingSeconds: prompt.speaking_seconds,
  };

  const initialAnswers: Record<string, DiagnosticAnswerValue> = {};
  for (const row of (answersResult.data ?? []) as Array<{
    content_id: string | null;
    skill: string;
    selected_option_ids: string[] | null;
    answer_text: string | null;
  }>) {
    if (!row.content_id) continue;
    initialAnswers[row.content_id] = {
      selectedOptionIds: row.selected_option_ids ?? [],
      answerText: row.answer_text ?? '',
    };
  }

  const initialWriting = writingRow
    ? {
        content: String((writingRow as { content?: unknown }).content ?? ''),
        wordCount: Number((writingRow as { word_count?: unknown }).word_count ?? 0),
      }
    : null;

  const initialRecordingPath =
    (recordingRow as { storage_path?: string } | null)?.storage_path ?? null;

  return (
    <DiagnosticRunner
      attempt={{
        id: attempt.id,
        expiresAt: attempt.expires_at ?? new Date(Date.now() + 70 * 60_000).toISOString(),
      }}
      userId={session.userId}
      reading={reading.questions.length > 0 ? reading : null}
      listening={listening.questions.length > 0 ? listening : null}
      writing={writing}
      speaking={speaking}
      initialAnswers={initialAnswers}
      initialWriting={initialWriting}
      initialRecordingPath={initialRecordingPath}
    />
  );
}
