'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const answerSchema = z.object({
  questionId: z.string().uuid(),
  selectedOptionIds: z.array(z.string().min(1).max(80)).max(20).default([]),
  answerText: z.string().max(5000).optional(),
});

const submitSchema = z.object({
  attemptId: z.string().uuid(),
  answers: z.array(answerSchema).max(200),
});

export interface SubmitPracticeResult {
  ok?: boolean;
  error?: string;
}

/**
 * Scores a reading/listening attempt exclusively on the server. The client
 * supplies only selected option ids and free-text answers; points, correctness
 * and the final percentage are computed inside `submit_practice_attempt`.
 */
export async function submitPracticeAttemptAction(input: unknown): Promise<SubmitPracticeResult> {
  const session = await requireStudent();
  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) {
    return { error: 'Javoblarni tekshirib qayta yuboring.' };
  }

  const supabase = await createServerSupabaseClient();

  const { data: attempt } = await supabase
    .from('practice_attempts')
    .select('id, user_id, status, content_type, content_id')
    .eq('id', parsed.data.attemptId)
    .maybeSingle();

  const attemptRow = attempt as unknown as
    | { id: string; user_id: string; status: string; content_type: string; content_id: string }
    | null;

  if (!attemptRow || attemptRow.user_id !== session.userId) {
    return { error: 'Urinish topilmadi.' };
  }

  if (attemptRow.status !== 'in_progress') {
    return { error: 'Bu urinish allaqachon topshirilgan.' };
  }

  const payload = parsed.data.answers.map((answer) => ({
    question_id: answer.questionId,
    selected_option_ids: answer.selectedOptionIds,
    answer_text: answer.answerText?.trim() || null,
  }));

  const { error } = await supabase.rpc('submit_practice_attempt', {
    p_attempt_id: parsed.data.attemptId,
    p_answers: payload,
  });

  if (error) {
    return { error: 'Javoblarni baholab bo‘lmadi. Qayta urinib ko‘ring.' };
  }

  if (attemptRow.content_type === 'reading_passage') {
    revalidatePath(`/reading/${attemptRow.content_id}`);
    revalidatePath('/reading');
  } else {
    revalidatePath(`/listening/${attemptRow.content_id}`);
    revalidatePath('/listening');
  }
  revalidatePath('/dashboard');
  revalidatePath('/results');
  revalidatePath('/analytics');

  return { ok: true };
}
