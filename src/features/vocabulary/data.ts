import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';
import type {
  CefrLevel,
  StudentVocabulary,
  VocabState,
  VocabularyWord,
} from '@/types/domain';
import { retentionRate } from '@/lib/vocabulary/sm2';
import { seededShuffle } from '@/lib/vocabulary/daily';
import type {
  DailyBatchView,
  DueRevisionView,
  RunnerItem,
  SourceWordGroup,
  VocabularyListStatus,
  VocabularyPageData,
  VocabularyStats,
  VocabSourceType,
  WordListRow,
} from '@/features/vocabulary/types';
import {
  DEFAULT_VOCABULARY_TARGETS,
  type VocabularyTargets,
} from '@/features/vocabulary/settings';

interface AssignmentRow {
  id: string;
  kind: 'new' | 'review';
  word_id: string;
  student_vocabulary_id: string | null;
  completed_at: string | null;
}

function unwrapWord(value: unknown): VocabularyWord | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as VocabularyWord | undefined) ?? null;
  return value as VocabularyWord;
}

function sanitizeSearchTerm(value: string): string {
  return value
    .replace(/[%_\\,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * Loads today's assignment ledger for the student. Returns null when no batch
 * has been prepared yet. Pending new words come first, then due reviews; the
 * order is stable for the whole day.
 */
export async function loadTodayBatch(
  supabase: SupabaseClient<Database>,
  userId: string,
  date: string,
  targets: VocabularyTargets = DEFAULT_VOCABULARY_TARGETS,
): Promise<DailyBatchView | null> {
  const { data: batchRow, error: batchError } = await supabase
    .from('vocabulary_daily_batches')
    .select('assigned_date')
    .eq('user_id', userId)
    .eq('assigned_date', date)
    .maybeSingle();
  if (batchError || !batchRow) return null;

  const { data: assignmentData } = await supabase
    .from('vocabulary_daily_assignments')
    .select('id, kind, word_id, student_vocabulary_id, completed_at')
    .eq('user_id', userId)
    .eq('assigned_date', date)
    .order('created_at', { ascending: true });

  const assignments = (assignmentData ?? []) as unknown as AssignmentRow[];
  if (assignments.length === 0) {
    return {
      date,
      items: [],
      completed: 0,
      total: 0,
      newTotal: 0,
      reviewTotal: 0,
      newTarget: targets.newTarget,
      reviewTarget: targets.reviewTarget,
      newShortage: targets.newTarget,
      reviewShortage: targets.reviewTarget,
      hasShortage: true,
    };
  }

  const wordIds = Array.from(new Set(assignments.map((row) => row.word_id)));
  const cardIds = Array.from(
    new Set(
      assignments
        .map((row) => row.student_vocabulary_id)
        .filter((value): value is string => Boolean(value)),
    ),
  );

  const wordsQuery = supabase.from('vocabulary_words').select('*').in('id', wordIds);
  const cardsQuery =
    cardIds.length > 0
      ? supabase
          .from('student_vocabulary')
          .select('*')
          .eq('user_id', userId)
          .in('id', cardIds)
      : Promise.resolve({ data: [], error: null });

  const [wordsResult, cardsResult] = await Promise.all([wordsQuery, cardsQuery]);

  const wordMap = new Map<string, VocabularyWord>();
  for (const row of (wordsResult.data ?? []) as unknown as VocabularyWord[]) {
    wordMap.set(row.id, row);
  }
  const cardMap = new Map<string, StudentVocabulary>();
  for (const row of (cardsResult.data ?? []) as unknown as StudentVocabulary[]) {
    cardMap.set(row.id, row);
  }

  const newItems: RunnerItem[] = [];
  const reviewItems: RunnerItem[] = [];
  let completed = 0;
  let newTotal = 0;
  let reviewTotal = 0;

  for (const assignment of assignments) {
    if (assignment.kind === 'new') newTotal += 1;
    else reviewTotal += 1;

    if (assignment.completed_at) {
      completed += 1;
      continue;
    }

    const word = wordMap.get(assignment.word_id);
    if (!word) continue;

    if (assignment.kind === 'new') {
      newItems.push({ id: assignment.id, kind: 'new', word, cardId: null, status: null });
    } else {
      const card = assignment.student_vocabulary_id
        ? cardMap.get(assignment.student_vocabulary_id) ?? null
        : null;
      // Suspended cards stay out of the queue until the student restores them.
      if (card && card.status === 'suspended') continue;
      reviewItems.push({
        id: assignment.id,
        kind: 'review',
        word,
        cardId: assignment.student_vocabulary_id,
        status: card?.status ?? null,
      });
    }
  }

  newItems.sort((a, b) => a.word.word.localeCompare(b.word.word));
  reviewItems.sort((a, b) => a.word.word.localeCompare(b.word.word));

  const items = [
    ...seededShuffle(newItems, `${userId}:${date}:new`),
    ...reviewItems,
  ];
  const newShortage = Math.max(0, targets.newTarget - newTotal);
  const reviewShortage = Math.max(0, targets.reviewTarget - reviewTotal);

  return {
    date,
    items,
    completed,
    total: completed + items.length,
    newTotal,
    reviewTotal,
    newTarget: targets.newTarget,
    reviewTarget: targets.reviewTarget,
    newShortage,
    reviewShortage,
    hasShortage: newShortage > 0 || reviewShortage > 0,
  };
}

/**
 * Cards that are due for spaced repetition right now. `Again` ratings schedule
 * the next review 10 minutes ahead, so they naturally leave this queue.
 */
export async function loadDueRevision(
  supabase: SupabaseClient<Database>,
  userId: string,
  nowIso: string = new Date().toISOString(),
  limit = 100,
  excludeCardIds: string[] = [],
): Promise<DueRevisionView> {
  // Cards already scheduled in today's batch are studied there, so the open
  // revision queue must not offer the same card a second time. The two query
  // branches are written out explicitly to keep Supabase's builder types
  // shallow enough for TypeScript.
  const result =
    excludeCardIds.length > 0
      ? await supabase
          .from('student_vocabulary')
          .select('*, vocabulary_words(*)', { count: 'exact' })
          .eq('user_id', userId)
          .in('status', ['learning', 'review'])
          .not('next_review_at', 'is', null)
          .lte('next_review_at', nowIso)
          .not('id', 'in', `(${excludeCardIds.join(',')})`)
          .order('next_review_at', { ascending: true })
          .limit(limit)
      : await supabase
          .from('student_vocabulary')
          .select('*, vocabulary_words(*)', { count: 'exact' })
          .eq('user_id', userId)
          .in('status', ['learning', 'review'])
          .not('next_review_at', 'is', null)
          .lte('next_review_at', nowIso)
          .order('next_review_at', { ascending: true })
          .limit(limit);

  const { data, count } = result;
  const items: RunnerItem[] = [];
  for (const row of (data ?? []) as unknown as Array<Record<string, unknown>>) {
    const word = unwrapWord(row.vocabulary_words);
    if (!word) continue;
    const card = row as unknown as StudentVocabulary;
    items.push({
      id: card.id,
      kind: 'review',
      word,
      cardId: card.id,
      status: card.status,
    });
  }

  return { items, totalDue: count ?? items.length };
}

export interface ListVocabularyOptions {
  status?: VocabularyListStatus;
  q?: string;
  page?: number;
  pageSize?: number;
}

/** Paginated personal vocabulary list with search and status filters. */
export async function listVocabularyCards(
  supabase: SupabaseClient<Database>,
  userId: string,
  options: ListVocabularyOptions = {},
): Promise<VocabularyPageData> {
  const status = options.status ?? 'all';
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.min(50, Math.max(5, Math.floor(options.pageSize ?? 12)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('student_vocabulary')
    .select('*, vocabulary_words!inner(*)', { count: 'exact' })
    .eq('user_id', userId);

  if (status === 'learning' || status === 'review' || status === 'mastered' || status === 'suspended') {
    query = query.eq('status', status);
  } else if (status === 'difficult') {
    query = query.or('status.eq.learning,lapses.gte.2,incorrect_count.gte.2');
  }

  const term = sanitizeSearchTerm(options.q ?? '');
  if (term) {
    query = query.ilike('vocabulary_words.word', `%${term}%`);
  }

  const { data, count } = await query
    .order('updated_at', { ascending: false })
    .range(from, to);

  const rows: WordListRow[] = [];
  for (const raw of (data ?? []) as unknown as Array<Record<string, unknown>>) {
    const word = unwrapWord(raw.vocabulary_words);
    if (!word) continue;
    rows.push({ card: raw as unknown as StudentVocabulary, word });
  }

  const total = count ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return { rows, total, page, pageSize, totalPages };
}

interface StatsRow {
  status: VocabState;
  repetitions: number;
  ease_factor: number | string;
  interval_days: number;
  next_review_at: string | null;
  correct_count: number;
  incorrect_count: number;
  lapses: number;
}

/** Real, database-derived vocabulary statistics — never sample values. */
export async function loadVocabularyStats(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<VocabularyStats> {
  const nowIso = new Date().toISOString();
  const [cardsResult, libraryResult, sourcesResult] = await Promise.all([
    supabase
      .from('student_vocabulary')
      .select(
        'status, repetitions, ease_factor, interval_days, next_review_at, correct_count, incorrect_count, lapses',
      )
      .eq('user_id', userId)
      .limit(5000),
    supabase.from('vocabulary_words').select('id', { count: 'exact', head: true }),
    supabase
      .from('vocabulary_sources')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
  ]);

  const rows = (cardsResult.data ?? []) as unknown as StatsRow[];
  let learning = 0;
  let review = 0;
  let mastered = 0;
  let suspended = 0;
  let dueNow = 0;
  let correct = 0;
  let incorrect = 0;
  let lapses = 0;
  let easeSum = 0;
  let intervalSum = 0;
  let intervalCount = 0;

  for (const row of rows) {
    if (row.status === 'learning') {
      learning += 1;
    } else if (row.status === 'review') {
      review += 1;
    } else if (row.status === 'mastered') {
      mastered += 1;
    } else if (row.status === 'suspended') {
      suspended += 1;
    }

    // `dueNow` mirrors `loadDueRevision` exactly: active (not suspended, not
    // mastered) cards whose next review date has passed. Cards rated "again"
    // are rescheduled a few minutes ahead and therefore are not due yet.
    const isActive = row.status === 'learning' || row.status === 'review';
    if (isActive && row.next_review_at && row.next_review_at <= nowIso) dueNow += 1;

    correct += Math.max(0, Number(row.correct_count) || 0);
    incorrect += Math.max(0, Number(row.incorrect_count) || 0);
    lapses += Math.max(0, Number(row.lapses) || 0);
    const ease = Number(row.ease_factor);
    if (Number.isFinite(ease)) easeSum += ease;
    const interval = Number(row.interval_days);
    if (Number.isFinite(interval) && interval > 0) {
      intervalSum += interval;
      intervalCount += 1;
    }
  }

  return {
    totalCards: rows.length,
    learning,
    review,
    mastered,
    suspended,
    dueNow,
    totalReviews: correct + incorrect,
    correct,
    incorrect,
    lapses,
    retention: retentionRate(correct, incorrect),
    averageEase: rows.length > 0 ? Math.round((easeSum / rows.length) * 100) / 100 : 0,
    averageInterval: intervalCount > 0 ? Math.round(intervalSum / intervalCount) : 0,
    libraryTotal: libraryResult.count ?? 0,
    sourcesCount: sourcesResult.count ?? 0,
  };
}

interface SourceRelationRow {
  word_id: string;
  vocabulary_words: unknown;
}

interface SourceRow {
  id: string;
  source_type: VocabSourceType;
  title: string;
  url: string | null;
  created_at: string;
  vocabulary_source_relations: SourceRelationRow[] | null;
}

/** Words the student saved, grouped by the material/source they came from. */
export async function listSourceWordGroups(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SourceWordGroup[]> {
  const { data } = await supabase
    .from('vocabulary_sources')
    .select(
      'id, source_type, title, url, created_at, vocabulary_source_relations(vocabulary_words(id, word, translation_uz, cefr_level))',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  const rows = (data ?? []) as unknown as SourceRow[];
  return rows.map((row) => {
    const seen = new Set<string>();
    const words: SourceWordGroup['words'] = [];
    for (const relation of row.vocabulary_source_relations ?? []) {
      const word = unwrapWord(relation.vocabulary_words);
      if (!word || seen.has(word.id)) continue;
      seen.add(word.id);
      words.push({
        id: word.id,
        word: word.word,
        translation_uz: word.translation_uz,
        cefr_level: word.cefr_level as CefrLevel,
      });
    }
    return {
      id: row.id,
      sourceType: row.source_type,
      title: row.title,
      url: row.url,
      createdAt: row.created_at,
      words,
    };
  });
}

/** Searches the shared vocabulary library — used by materials/reading tools. */
export async function searchVocabularyLibrary(
  supabase: SupabaseClient<Database>,
  query: string,
  limit = 12,
): Promise<VocabularyWord[]> {
  const term = sanitizeSearchTerm(query);
  if (!term) return [];
  const { data } = await supabase
    .from('vocabulary_words')
    .select('*')
    .ilike('word', `%${term}%`)
    .order('word', { ascending: true })
    .limit(Math.min(25, Math.max(1, limit)));
  return (data ?? []) as unknown as VocabularyWord[];
}
