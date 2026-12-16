import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  findActiveAttempt,
  listPracticeAttempts,
} from '@/features/practice/data';
import {
  normalizeQuestion,
  type PracticeAttemptRow,
  type PracticeQuestionView,
} from '@/features/practice/types';
import type { CefrLevel, ListeningMaterial } from '@/types/domain';
import type { Database } from '@/types/database';

export interface ListeningCard {
  material: ListeningMaterial;
  attemptsCount: number;
  bestPercentage: number | null;
  lastAttempt: PracticeAttemptRow | null;
  activeAttemptId: string | null;
}

export async function listListeningMaterials(
  supabase: SupabaseClient<Database>,
  userId: string,
  level?: CefrLevel | null,
): Promise<ListeningCard[]> {
  let query = supabase
    .from('listening_materials')
    .select('*')
    .eq('status', 'published')
    .order('cefr_level', { ascending: true })
    .order('created_at', { ascending: false });

  if (level) query = query.eq('cefr_level', level);

  const [{ data: materialsData }, { data: attemptsData }, { data: activeData }] = await Promise.all([
    query,
    supabase
      .from('practice_attempts')
      .select('id, content_id, percentage, status, submitted_at, score, max_score')
      .eq('user_id', userId)
      .eq('content_type', 'listening_material')
      .eq('status', 'submitted')
      .order('submitted_at', { ascending: false })
      .limit(200),
    supabase
      .from('practice_attempts')
      .select('id, content_id')
      .eq('user_id', userId)
      .eq('content_type', 'listening_material')
      .eq('status', 'in_progress')
      .limit(200),
  ]);

  const attempts = (attemptsData ?? []) as unknown as Array<{
    id: string;
    content_id: string;
    percentage: number | string | null;
    submitted_at: string | null;
  }>;
  const activeByContent = new Map(
    ((activeData ?? []) as unknown as Array<{ id: string; content_id: string }>).map((row) => [
      row.content_id,
      row.id,
    ]),
  );

  const byContent = new Map<string, typeof attempts>();
  for (const attempt of attempts) {
    const list = byContent.get(attempt.content_id) ?? [];
    list.push(attempt);
    byContent.set(attempt.content_id, list);
  }

  return ((materialsData ?? []) as unknown as ListeningMaterial[]).map((material) => {
    const list = byContent.get(material.id) ?? [];
    const percentages = list
      .map((item) => (item.percentage === null ? null : Number(item.percentage)))
      .filter((value): value is number => value !== null && Number.isFinite(value));
    return {
      material,
      attemptsCount: list.length,
      bestPercentage: percentages.length > 0 ? Math.max(...percentages) : null,
      lastAttempt: (list[0] as unknown as PracticeAttemptRow | undefined) ?? null,
      activeAttemptId: activeByContent.get(material.id) ?? null,
    };
  });
}

export async function getListeningMaterial(
  supabase: SupabaseClient<Database>,
  materialId: string,
): Promise<ListeningMaterial | null> {
  const { data } = await supabase
    .from('listening_materials')
    .select('*')
    .eq('id', materialId)
    .eq('status', 'published')
    .maybeSingle();
  return (data ?? null) as unknown as ListeningMaterial | null;
}

export async function getListeningQuestions(
  supabase: SupabaseClient<Database>,
  materialId: string,
): Promise<PracticeQuestionView[]> {
  const { data } = await supabase
    .from('listening_questions')
    .select('id, prompt, question_type, options, points, sort_order')
    .eq('material_id', materialId)
    .order('sort_order', { ascending: true });

  return ((data ?? []) as unknown as Array<{
    id: string;
    prompt: string;
    question_type: string;
    options: unknown;
    points: number | string;
    sort_order: number;
  }>).map(normalizeQuestion);
}

export async function getListeningPracticeState(
  supabase: SupabaseClient<Database>,
  userId: string,
  materialId: string,
) {
  const [activeAttempt, attempts] = await Promise.all([
    findActiveAttempt(supabase, userId, 'listening_material', materialId),
    listPracticeAttempts(supabase, userId, 'listening_material', materialId),
  ]);
  return { activeAttempt, attempts };
}
