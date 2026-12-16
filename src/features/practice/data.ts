import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';
import type {
  PracticeAttemptRow,
  PracticeReview,
} from '@/features/practice/types';

export async function loadPracticeAttempt(
  supabase: SupabaseClient<Database>,
  attemptId: string,
): Promise<PracticeAttemptRow | null> {
  const { data } = await supabase
    .from('practice_attempts')
    .select(
      'id, user_id, skill, content_type, content_id, status, started_at, submitted_at, duration_seconds, score, max_score, percentage',
    )
    .eq('id', attemptId)
    .maybeSingle();

  return (data ?? null) as unknown as PracticeAttemptRow | null;
}

export async function findActiveAttempt(
  supabase: SupabaseClient<Database>,
  userId: string,
  contentType: 'reading_passage' | 'listening_material',
  contentId: string,
): Promise<PracticeAttemptRow | null> {
  const { data } = await supabase
    .from('practice_attempts')
    .select(
      'id, user_id, skill, content_type, content_id, status, started_at, submitted_at, duration_seconds, score, max_score, percentage',
    )
    .eq('user_id', userId)
    .eq('content_type', contentType)
    .eq('content_id', contentId)
    .eq('status', 'in_progress')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data ?? null) as unknown as PracticeAttemptRow | null;
}

export async function loadPracticeReview(
  supabase: SupabaseClient<Database>,
  attemptId: string,
): Promise<PracticeReview | null> {
  const { data, error } = await supabase.rpc('get_practice_review', {
    p_attempt_id: attemptId,
  });
  if (error || !data || typeof data !== 'object') return null;

  const review = data as unknown as PracticeReview;
  if (!Array.isArray(review.items)) return null;
  return review;
}

export async function listPracticeAttempts(
  supabase: SupabaseClient<Database>,
  userId: string,
  contentType: 'reading_passage' | 'listening_material',
  contentId: string,
  limit = 8,
): Promise<PracticeAttemptRow[]> {
  const { data } = await supabase
    .from('practice_attempts')
    .select(
      'id, user_id, skill, content_type, content_id, status, started_at, submitted_at, duration_seconds, score, max_score, percentage',
    )
    .eq('user_id', userId)
    .eq('content_type', contentType)
    .eq('content_id', contentId)
    .eq('status', 'submitted')
    .order('submitted_at', { ascending: false })
    .limit(limit);

  return (data ?? []) as unknown as PracticeAttemptRow[];
}
