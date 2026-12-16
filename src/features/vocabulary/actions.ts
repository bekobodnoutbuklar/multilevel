'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { loadVocabularyConfig } from '@/features/vocabulary/settings';
import { requireStudent } from '@/lib/auth/session';
import { hasServiceRole } from '@/lib/config/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { DEFAULT_TIMEZONE, todayISO } from '@/lib/utils/date';
import { normalizeWord } from '@/lib/utils/text';
import {
  buildDailyBatch,
  sortByLevelPriority,
  type NewWordCandidate,
} from '@/lib/vocabulary/daily';
import { initialCardState, reviewCard } from '@/lib/vocabulary/sm2';
import type {
  CefrLevel,
  StudentVocabulary,
  VocabRating,
  VocabState,
  VocabularyWord,
} from '@/types/domain';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function revalidateVocabularyPaths(): void {
  const paths = [
    '/vocabulary',
    '/vocabulary/learn',
    '/vocabulary/revision',
    '/vocabulary/words',
    '/vocabulary/difficult',
    '/vocabulary/mastered',
    '/vocabulary/sources',
    '/vocabulary/stats',
    '/dashboard',
    '/plan',
  ];
  for (const path of paths) revalidatePath(path);
}

type AdminClient = ReturnType<typeof createAdminClient>;

function timezoneOf(profile: { timezone?: string | null }): string {
  return profile.timezone || DEFAULT_TIMEZONE;
}

// ---------------------------------------------------------------------------
// Daily batch preparation
// ---------------------------------------------------------------------------

interface BatchRow {
  id: string;
  kind: 'new' | 'review';
  word_id: string;
  student_vocabulary_id: string | null;
  completed_at: string | null;
  assigned_date: string;
}

interface DueCardRow {
  id: string;
  word_id: string;
  next_review_at: string | null;
}

interface CandidateRow {
  id: string;
  word: string;
  normalized: string;
  cefr_level: CefrLevel;
  topic: string | null;
}

/**
 * Idempotently prepares today's 10 new + 10 review batch and opens the runner.
 *
 * The batch is deterministic for `${userId}:${date}` and protected by unique
 * constraints, so double clicks or concurrent tabs cannot create duplicates.
 * Shortages are recorded honestly: no words are fabricated to fill the target.
 */
export async function prepareDailyBatchAction(): Promise<void> {
  const session = await requireStudent();
  const date = todayISO(timezoneOf(session.profile));

  if (!hasServiceRole()) redirect('/vocabulary?error=batch');

  let admin: AdminClient;
  try {
    admin = createAdminClient();
  } catch {
    redirect('/vocabulary?error=batch');
  }

  // Already prepared? Go straight to the runner.
  const { data: existingBatch, error: existingBatchError } = await admin
    .from('vocabulary_daily_batches')
    .select('assigned_date')
    .eq('user_id', session.userId)
    .eq('assigned_date', date)
    .maybeSingle();
  if (existingBatchError) redirect('/vocabulary?error=batch');
  if (existingBatch) {
    revalidateVocabularyPaths();
    redirect('/vocabulary/learn');
  }

  const config = await loadVocabularyConfig();
  const nowIso = new Date().toISOString();

  const [learnedResult, priorNewResult, dueResult, wordsResult] = await Promise.all([
    admin
      .from('student_vocabulary')
      .select('word_id')
      .eq('user_id', session.userId)
      .limit(10000),
    admin
      .from('vocabulary_daily_assignments')
      .select('word_id')
      .eq('user_id', session.userId)
      .eq('kind', 'new')
      .limit(50000),
    admin
      .from('student_vocabulary')
      .select('id, word_id, next_review_at')
      .eq('user_id', session.userId)
      .in('status', ['learning', 'review'])
      .not('next_review_at', 'is', null)
      .lte('next_review_at', nowIso)
      .order('next_review_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(config.targets.reviewTarget),
    admin
      .from('vocabulary_words')
      .select('id, word, normalized, cefr_level, topic')
      .eq('cefr_level', 'C1')
      .or(`visibility.eq.global,created_by.eq.${session.userId}`)
      .order('word', { ascending: true })
      .limit(5000),
  ]);

  if (
    learnedResult.error ||
    priorNewResult.error ||
    dueResult.error ||
    wordsResult.error
  ) {
    redirect('/vocabulary?error=batch');
  }

  const learnedIds = ((learnedResult.data ?? []) as unknown as Array<{ word_id: string }>).map(
    (row) => row.word_id,
  );
  const priorNewIds = (
    (priorNewResult.data ?? []) as unknown as Array<{ word_id: string }>
  ).map((row) => row.word_id);
  const excludedWordIds = Array.from(new Set([...learnedIds, ...priorNewIds]));

  const dueCards = (dueResult.data ?? []) as unknown as DueCardRow[];
  const candidates: NewWordCandidate[] = sortByLevelPriority(
    ((wordsResult.data ?? []) as unknown as CandidateRow[])
      .filter((row) => row.cefr_level === 'C1')
      .map((row) => ({
        id: row.id,
        normalized: row.normalized,
        cefrLevel: row.cefr_level,
        topic: row.topic ?? undefined,
      })),
  );

  const batch = buildDailyBatch({
    newCandidates: candidates,
    dueReviewIds: dueCards.map((card) => card.id),
    newTarget: config.targets.newTarget,
    reviewTarget: config.targets.reviewTarget,
    seed: `${session.userId}:${date}`,
    excludedWordIds,
  });

  const cardById = new Map(dueCards.map((card) => [card.id, card]));
  const assignmentRows = [
    ...batch.newWordIds.map((wordId) => ({
      user_id: session.userId,
      assigned_date: date,
      word_id: wordId,
      kind: 'new' as const,
      student_vocabulary_id: null,
    })),
    ...batch.reviewIds.flatMap((cardId) => {
      const card = cardById.get(cardId);
      if (!card) return [];
      return [
        {
          user_id: session.userId,
          assigned_date: date,
          word_id: card.word_id,
          kind: 'review' as const,
          student_vocabulary_id: card.id,
        },
      ];
    }),
  ];

  if (assignmentRows.length > 0) {
    const { error: assignmentsError } = await admin
      .from('vocabulary_daily_assignments')
      .upsert(assignmentRows, {
        onConflict: 'user_id,assigned_date,word_id',
        ignoreDuplicates: true,
      });
    if (assignmentsError) redirect('/vocabulary?error=batch');
  }

  // Marker row: written last so the runner never observes a half-written batch.
  const { error: markerError } = await admin
    .from('vocabulary_daily_batches')
    .upsert(
      { user_id: session.userId, assigned_date: date },
      { onConflict: 'user_id,assigned_date', ignoreDuplicates: true },
    );
  if (markerError) redirect('/vocabulary?error=batch');

  revalidateVocabularyPaths();
  redirect('/vocabulary/learn');
}

// ---------------------------------------------------------------------------
// Rating (SM-2 scheduler lives in TypeScript)
// ---------------------------------------------------------------------------

export type VocabularyActionError =
  | 'invalid'
  | 'config'
  | 'assignment'
  | 'card'
  | 'not_due'
  | 'not_found'
  | 'unavailable'
  | 'failed';

export interface RateVocabularyInput {
  /** Daily batch assignment id. Required for batch mode. */
  assignmentId?: string;
  /** Due card id. Required for revision mode. */
  studentVocabularyId?: string;
  rating: VocabRating;
}

export interface RateVocabularyResult {
  ok: boolean;
  error?: VocabularyActionError;
  outcome?: {
    status: VocabState;
    intervalDays: number;
    easeFactor: number;
    nextReviewAt: string;
    correct: boolean;
  };
}

const rateSchema = z
  .object({
    assignmentId: z.string().uuid().optional(),
    studentVocabularyId: z.string().uuid().optional(),
    rating: z.enum(['again', 'hard', 'good', 'easy']),
  })
  .refine(
    (value) => Boolean(value.assignmentId) !== Boolean(value.studentVocabularyId),
    { message: 'Provide exactly one target.' },
  );

/**
 * Rates one vocabulary item and reschedules it with SM-2.
 *
 * - Batch mode claims the assignment first with a conditional update, making a
 *   repeated or double-clicked rating harmless.
 * - Revision mode only accepts cards that are actually due.
 * - All writes happen after explicit ownership checks on the server.
 */
export async function rateVocabularyAction(
  input: RateVocabularyInput,
): Promise<RateVocabularyResult> {
  const session = await requireStudent();
  const parsed = rateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  if (!hasServiceRole()) return { ok: false, error: 'config' };

  let admin: AdminClient;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'config' };
  }

  const config = await loadVocabularyConfig();
  const now = new Date();
  const nowIso = now.toISOString();
  const date = todayISO(timezoneOf(session.profile));
  const { assignmentId, studentVocabularyId, rating } = parsed.data;

  let assignment: BatchRow | null = null;
  let card: StudentVocabulary | null = null;

  if (assignmentId) {
    const { data, error } = await admin
      .from('vocabulary_daily_assignments')
      .select('id, kind, word_id, student_vocabulary_id, completed_at, assigned_date')
      .eq('id', assignmentId)
      .eq('user_id', session.userId)
      .eq('assigned_date', date)
      .maybeSingle();
    if (error || !data) return { ok: false, error: 'assignment' };

    const row = data as unknown as BatchRow;
    if (row.completed_at) return { ok: false, error: 'assignment' };
    assignment = row;

    if (row.kind === 'review') {
      if (!row.student_vocabulary_id) return { ok: false, error: 'card' };
      const cardResult = await admin
        .from('student_vocabulary')
        .select('*')
        .eq('id', row.student_vocabulary_id)
        .eq('user_id', session.userId)
        .maybeSingle();
      if (cardResult.error || !cardResult.data) return { ok: false, error: 'card' };
      const existing = cardResult.data as unknown as StudentVocabulary;
      if (existing.status === 'suspended') return { ok: false, error: 'card' };
      card = existing;
    }
  } else if (studentVocabularyId) {
    const cardResult = await admin
      .from('student_vocabulary')
      .select('*')
      .eq('id', studentVocabularyId)
      .eq('user_id', session.userId)
      .maybeSingle();
    if (cardResult.error || !cardResult.data) return { ok: false, error: 'card' };
    const existing = cardResult.data as unknown as StudentVocabulary;
    if (existing.status !== 'learning' && existing.status !== 'review') {
      return { ok: false, error: 'card' };
    }
    if (!existing.next_review_at || existing.next_review_at > nowIso) {
      return { ok: false, error: 'not_due' };
    }
    card = existing;
  } else {
    return { ok: false, error: 'invalid' };
  }

  // 1. Claim the daily assignment atomically (only one request can win).
  let claimedAssignmentId: string | null = null;
  if (assignment) {
    const claim = await admin
      .from('vocabulary_daily_assignments')
      .update({ completed_at: nowIso })
      .eq('id', assignment.id)
      .eq('user_id', session.userId)
      .is('completed_at', null)
      .select('id');
    if (claim.error) return { ok: false, error: 'failed' };
    const claimedRows = (claim.data ?? []) as unknown as Array<{ id: string }>;
    if (claimedRows.length === 0) return { ok: false, error: 'assignment' };
    claimedAssignmentId = assignment.id;
  }

  const revertClaim = async (): Promise<void> => {
    if (!claimedAssignmentId) return;
    await admin
      .from('vocabulary_daily_assignments')
      .update({ completed_at: null })
      .eq('id', claimedAssignmentId)
      .eq('user_id', session.userId);
  };

  // 2. A "new" assignment becomes a real student card on first rating. If the
  //    word was saved from a material in the meantime, reuse that card/state.
  let createdCard = false;
  if (assignment && assignment.kind === 'new') {
    const existingResult = await admin
      .from('student_vocabulary')
      .select('*')
      .eq('user_id', session.userId)
      .eq('word_id', assignment.word_id)
      .maybeSingle();
    if (existingResult.error) {
      await revertClaim();
      return { ok: false, error: 'failed' };
    }

    if (existingResult.data) {
      card = existingResult.data as unknown as StudentVocabulary;
    } else {
      const init = initialCardState(config.sm2);
      const inserted = await admin
        .from('student_vocabulary')
        .insert({
          user_id: session.userId,
          word_id: assignment.word_id,
          status: 'learning' satisfies VocabState,
          repetitions: init.repetitions,
          ease_factor: Math.round(init.easeFactor * 100) / 100,
          interval_days: init.intervalDays,
          next_review_at: null,
        })
        .select('*')
        .single();

      if (inserted.error || !inserted.data) {
        // Unique-constraint race: another tab created the card first.
        const retry = await admin
          .from('student_vocabulary')
          .select('*')
          .eq('user_id', session.userId)
          .eq('word_id', assignment.word_id)
          .maybeSingle();
        if (retry.error || !retry.data) {
          await revertClaim();
          return { ok: false, error: 'failed' };
        }
        card = retry.data as unknown as StudentVocabulary;
      } else {
        card = inserted.data as unknown as StudentVocabulary;
        createdCard = true;
      }
    }
  }

  if (!card) {
    await revertClaim();
    return { ok: false, error: 'card' };
  }

  const previous = {
    status: card.status,
    repetitions: Math.max(0, Number(card.repetitions) || 0),
    easeFactor: Number.isFinite(Number(card.ease_factor))
      ? Number(card.ease_factor)
      : (config.sm2.initialEase ?? 2.5),
    intervalDays: Math.max(0, Number(card.interval_days) || 0),
    nextReviewAt: card.next_review_at,
    lastReviewedAt: card.last_reviewed_at,
    correctCount: Math.max(0, Number(card.correct_count) || 0),
    incorrectCount: Math.max(0, Number(card.incorrect_count) || 0),
    lapses: Math.max(0, Number(card.lapses) || 0),
  };

  // 3. Deterministic SM-2 transition.
  const outcome = reviewCard(
    {
      repetitions: previous.repetitions,
      easeFactor: previous.easeFactor,
      intervalDays: previous.intervalDays,
    },
    rating,
    now,
    config.sm2,
  );
  const easeForDb = Math.round(outcome.easeFactor * 100) / 100;
  const nextReviewIso = outcome.nextReviewAt.toISOString();

  const rollback = async (): Promise<void> => {
    if (createdCard && card) {
      await admin
        .from('student_vocabulary')
        .delete()
        .eq('id', card.id)
        .eq('user_id', session.userId);
      return;
    }
    if (!card) return;
    await admin
      .from('student_vocabulary')
      .update({
        status: previous.status,
        repetitions: previous.repetitions,
        ease_factor: Math.round(previous.easeFactor * 100) / 100,
        interval_days: previous.intervalDays,
        next_review_at: previous.nextReviewAt,
        last_reviewed_at: previous.lastReviewedAt,
        correct_count: previous.correctCount,
        incorrect_count: previous.incorrectCount,
        lapses: previous.lapses,
      })
      .eq('id', card.id)
      .eq('user_id', session.userId);
  };

  const updateResult = await admin
    .from('student_vocabulary')
    .update({
      status: outcome.status satisfies VocabState,
      repetitions: outcome.repetitions,
      ease_factor: easeForDb,
      interval_days: outcome.intervalDays,
      next_review_at: nextReviewIso,
      last_reviewed_at: nowIso,
      correct_count: previous.correctCount + (outcome.correct ? 1 : 0),
      incorrect_count: previous.incorrectCount + (outcome.correct ? 0 : 1),
      lapses: previous.lapses + (outcome.lapsed ? 1 : 0),
    })
    .eq('id', card.id)
    .eq('user_id', session.userId)
    .select('id');
  const updatedRows = (updateResult.data ?? []) as unknown as Array<{ id: string }>;
  if (updateResult.error || updatedRows.length === 0) {
    await revertClaim();
    return { ok: false, error: 'failed' };
  }

  const reviewResult = await admin.from('vocabulary_reviews').insert({
    user_id: session.userId,
    student_vocabulary_id: card.id,
    rating,
    prev_interval: previous.intervalDays,
    next_interval: outcome.intervalDays,
    prev_ease: Math.round(previous.easeFactor * 100) / 100,
    next_ease: easeForDb,
    reviewed_at: nowIso,
  });
  if (reviewResult.error) {
    await rollback();
    await revertClaim();
    return { ok: false, error: 'failed' };
  }

  revalidateVocabularyPaths();

  return {
    ok: true,
    outcome: {
      status: outcome.status,
      intervalDays: outcome.intervalDays,
      easeFactor: easeForDb,
      nextReviewAt: nextReviewIso,
      correct: outcome.correct,
    },
  };
}

// ---------------------------------------------------------------------------
// Suspend / restore a card
// ---------------------------------------------------------------------------

/**
 * Form action: suspends a card (removed from batches and the revision queue)
 * or restores it due immediately. Progress counters are preserved.
 */
export async function setVocabularySuspendedAction(formData: FormData): Promise<void> {
  const session = await requireStudent();

  const rawReturnTo = formData.get('returnTo');
  const returnTo =
    typeof rawReturnTo === 'string' &&
    /^\/vocabulary(?:\/[a-z-]+)?(?:\?[^\s]*)?$/.test(rawReturnTo) &&
    !rawReturnTo.includes('//')
      ? rawReturnTo
      : '/vocabulary/words';
  const withError = (code: string): string =>
    `${returnTo}${returnTo.includes('?') ? '&' : '?'}error=${code}`;

  const parsed = z
    .object({
      id: z.string().uuid(),
      suspend: z.enum(['true', 'false']),
    })
    .safeParse({
      id: formData.get('studentVocabularyId'),
      suspend: formData.get('suspend'),
    });
  if (!parsed.success) redirect(withError('invalid'));

  if (!hasServiceRole()) redirect(withError('config'));

  let admin: AdminClient;
  try {
    admin = createAdminClient();
  } catch {
    redirect(withError('config'));
  }

  const { data: cardData, error: cardError } = await admin
    .from('student_vocabulary')
    .select('*')
    .eq('id', parsed.data.id)
    .eq('user_id', session.userId)
    .maybeSingle();
  if (cardError) redirect(withError('save'));
  if (!cardData) redirect(withError('not_found'));

  const card = cardData as unknown as StudentVocabulary;
  const nowIso = new Date().toISOString();
  const shouldSuspend = parsed.data.suspend === 'true';

  let update: { status: VocabState; next_review_at: string | null };
  if (shouldSuspend) {
    update = { status: 'suspended', next_review_at: null };
  } else {
    const config = await loadVocabularyConfig();
    const threshold = config.sm2.masteredIntervalDays ?? 60;
    const interval = Math.max(0, Number(card.interval_days) || 0);
    const repetitions = Math.max(0, Number(card.repetitions) || 0);
    const restored: VocabState =
      interval >= threshold ? 'mastered' : repetitions > 0 && interval > 0 ? 'review' : 'learning';
    update = { status: restored, next_review_at: nowIso };
  }

  const { error: updateError } = await admin
    .from('student_vocabulary')
    .update(update)
    .eq('id', card.id)
    .eq('user_id', session.userId);
  if (updateError) redirect(withError('save'));

  revalidateVocabularyPaths();
  redirect(returnTo);
}

// ---------------------------------------------------------------------------
// Save a word from a material / article / manual entry
// ---------------------------------------------------------------------------

export interface SaveVocabularyInput {
  /** Existing library word selected by id. */
  wordId?: string;
  word: string;
  /** Required when creating a custom word (no wordId). */
  translationUz?: string;
  definitionEn?: string;
  exampleSentence?: string;
  partOfSpeech?: string;
  cefrLevel?: CefrLevel;
  phonetic?: string;
  synonyms?: string[];
  antonyms?: string[];
  collocations?: string[];
  topic?: string;
  sourceType?: 'library' | 'article' | 'podcast' | 'mock_exam' | 'manual';
  sourceTitle?: string;
  sourceUrl?: string;
  /** Reuse an existing source row the student already owns. */
  sourceId?: string;
  /** Attach the word to an owned uploaded material. */
  materialId?: string;
}

export interface SaveVocabularyResult {
  ok: boolean;
  error?: VocabularyActionError;
  wordId?: string;
  cardId?: string;
  alreadySaved?: boolean;
}

const saveWordSchema = z
  .object({
    wordId: z.string().uuid().optional(),
    word: z.string().trim().min(1).max(80),
    translationUz: z.string().trim().max(300).optional(),
    definitionEn: z.string().trim().max(1000).optional(),
    exampleSentence: z.string().trim().max(1000).optional(),
    partOfSpeech: z.string().trim().max(40).optional(),
    cefrLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional(),
    phonetic: z.string().trim().max(80).optional(),
    synonyms: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    antonyms: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    collocations: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    topic: z.string().trim().max(60).optional(),
    sourceType: z.enum(['library', 'article', 'podcast', 'mock_exam', 'manual']).optional(),
    sourceTitle: z.string().trim().max(200).optional(),
    sourceUrl: z.union([z.string().trim().url().max(500), z.literal('')]).optional(),
    sourceId: z.string().uuid().optional(),
    materialId: z.string().uuid().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.wordId) return;
    if (!value.translationUz) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['translationUz'],
        message: 'Tarjima kiritilishi shart.',
      });
    }
    if (!value.definitionEn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['definitionEn'],
        message: 'Ta’rif kiritilishi shart.',
      });
    }
  });

interface WordDbRow extends VocabularyWord {
  visibility?: string | null;
  created_by?: string | null;
}

interface MaterialRef {
  id: string;
  title: string;
  material_type: 'article' | 'podcast';
  source_url: string | null;
}

function isUsableWord(row: WordDbRow, userId: string): boolean {
  return row.visibility !== 'personal' || row.created_by === userId;
}

/**
 * Saves a word to the student's personal vocabulary, due immediately.
 *
 * The word may come from the shared library (`wordId`) or be a custom entry
 * with its own translation/definition. Custom words are stored as `personal`
 * and are invisible to other students. Repeated saves are idempotent: the SM-2
 * state is never reset, and the source relation is simply ensured.
 */
export async function saveVocabularyWordAction(
  input: SaveVocabularyInput,
): Promise<SaveVocabularyResult> {
  const session = await requireStudent();
  const parsed = saveWordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  if (!hasServiceRole()) return { ok: false, error: 'config' };

  let admin: AdminClient;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'config' };
  }

  const data = parsed.data;
  const nowIso = new Date().toISOString();
  const normalized = normalizeWord(data.word);
  if (normalized.length < 2 || normalized.length > 80) {
    return { ok: false, error: 'invalid' };
  }

  const config = await loadVocabularyConfig();

  // 1. Verify an attached material before writing anything.
  let material: MaterialRef | null = null;
  if (data.materialId) {
    const { data: materialData, error: materialError } = await admin
      .from('uploaded_materials')
      .select('id, title, material_type, source_url')
      .eq('id', data.materialId)
      .eq('user_id', session.userId)
      .maybeSingle();
    if (materialError) return { ok: false, error: 'failed' };
    if (!materialData) return { ok: false, error: 'not_found' };
    material = materialData as unknown as MaterialRef;
  }

  // 2. Resolve or create the headword.
  let word: WordDbRow | null = null;
  if (data.wordId) {
    const { data: wordData, error: wordError } = await admin
      .from('vocabulary_words')
      .select('*')
      .eq('id', data.wordId)
      .maybeSingle();
    if (wordError) return { ok: false, error: 'failed' };
    if (!wordData) return { ok: false, error: 'not_found' };
    const found = wordData as unknown as WordDbRow;
    if (!isUsableWord(found, session.userId)) return { ok: false, error: 'not_found' };
    word = found;
  } else {
    const { data: byName, error: byNameError } = await admin
      .from('vocabulary_words')
      .select('*')
      .eq('normalized', normalized)
      .maybeSingle();
    if (byNameError) return { ok: false, error: 'failed' };

    if (byName) {
      const found = byName as unknown as WordDbRow;
      if (!isUsableWord(found, session.userId)) return { ok: false, error: 'unavailable' };
      word = found;
    } else {
      const { data: insertedWord, error: insertWordError } = await admin
        .from('vocabulary_words')
        .insert({
          word: data.word.trim(),
          normalized,
          translation_uz: data.translationUz!.trim(),
          definition_en: data.definitionEn!.trim(),
          example_sentence: data.exampleSentence?.trim() ?? '',
          part_of_speech: data.partOfSpeech?.trim() || 'unknown',
          cefr_level: data.cefrLevel ?? 'C1',
          phonetic: data.phonetic?.trim() || null,
          synonyms: data.synonyms ?? [],
          antonyms: data.antonyms ?? [],
          collocations: data.collocations ?? [],
          topic: data.topic?.trim() || 'general',
          created_by: session.userId,
          visibility: 'personal',
        })
        .select('*')
        .single();

      if (insertWordError || !insertedWord) {
        // Unique-constraint race on `normalized`: reuse only if it is ours.
        const { data: retry } = await admin
          .from('vocabulary_words')
          .select('*')
          .eq('normalized', normalized)
          .maybeSingle();
        if (!retry) return { ok: false, error: 'failed' };
        const found = retry as unknown as WordDbRow;
        if (!isUsableWord(found, session.userId)) return { ok: false, error: 'unavailable' };
        word = found;
      } else {
        word = insertedWord as unknown as WordDbRow;
      }
    }
  }

  if (!word) return { ok: false, error: 'failed' };
  const resolvedWord = word;

  // 3. Resolve / create the source row and link it to the word.
  let sourceId: string | null = null;
  if (data.sourceId) {
    const { data: existingSource, error: sourceError } = await admin
      .from('vocabulary_sources')
      .select('id')
      .eq('id', data.sourceId)
      .eq('user_id', session.userId)
      .maybeSingle();
    if (sourceError) return { ok: false, error: 'failed' };
    if (!existingSource) return { ok: false, error: 'not_found' };
    sourceId = (existingSource as unknown as { id: string }).id;
  } else if (material) {
    const { data: existingSource, error: existingSourceError } = await admin
      .from('vocabulary_sources')
      .select('id')
      .eq('user_id', session.userId)
      .eq('material_id', material.id)
      .limit(1);
    if (existingSourceError) return { ok: false, error: 'failed' };
    const existingRows = (existingSource ?? []) as unknown as Array<{ id: string }>;
    if (existingRows[0]) {
      sourceId = existingRows[0].id;
    } else {
      const { data: insertedSource, error: insertSourceError } = await admin
        .from('vocabulary_sources')
        .insert({
          source_type: data.sourceType ?? (material.material_type === 'podcast' ? 'podcast' : 'article'),
          title: data.sourceTitle?.trim() || material.title,
          url: data.sourceUrl?.trim() || material.source_url || null,
          material_id: material.id,
          user_id: session.userId,
        })
        .select('id')
        .single();
      if (insertSourceError || !insertedSource) return { ok: false, error: 'failed' };
      sourceId = (insertedSource as unknown as { id: string }).id;
    }
  } else if (data.sourceTitle || data.sourceType) {
    const { data: insertedSource, error: insertSourceError } = await admin
      .from('vocabulary_sources')
      .insert({
        source_type: data.sourceType ?? 'manual',
        title: data.sourceTitle?.trim() || 'Shaxsiy lug‘at',
        url: data.sourceUrl?.trim() || null,
        user_id: session.userId,
      })
      .select('id')
      .single();
    if (insertSourceError || !insertedSource) return { ok: false, error: 'failed' };
    sourceId = (insertedSource as unknown as { id: string }).id;
  }

  if (sourceId) {
    const { error: relationError } = await admin
      .from('vocabulary_source_relations')
      .upsert(
        { word_id: resolvedWord.id, source_id: sourceId },
        { onConflict: 'word_id,source_id', ignoreDuplicates: true },
      );
    if (relationError) return { ok: false, error: 'failed' };
  }

  // 4. Create the card at most once, due immediately with initial SM-2 state.
  const { data: existingCardData, error: existingCardError } = await admin
    .from('student_vocabulary')
    .select('id')
    .eq('user_id', session.userId)
    .eq('word_id', resolvedWord.id)
    .maybeSingle();
  if (existingCardError) return { ok: false, error: 'failed' };
  if (existingCardData) {
    revalidateVocabularyPaths();
    return {
      ok: true,
      wordId: resolvedWord.id,
      cardId: (existingCardData as unknown as { id: string }).id,
      alreadySaved: true,
    };
  }

  const init = initialCardState(config.sm2);
  const { data: insertedCard, error: insertCardError } = await admin
    .from('student_vocabulary')
    .insert({
      user_id: session.userId,
      word_id: resolvedWord.id,
      status: 'learning' satisfies VocabState,
      repetitions: init.repetitions,
      ease_factor: Math.round(init.easeFactor * 100) / 100,
      interval_days: init.intervalDays,
      next_review_at: nowIso,
    })
    .select('id')
    .single();

  if (insertCardError || !insertedCard) {
    // Unique-constraint race: the card already exists, state is untouched.
    const { data: retry } = await admin
      .from('student_vocabulary')
      .select('id')
      .eq('user_id', session.userId)
      .eq('word_id', resolvedWord.id)
      .maybeSingle();
    if (!retry) return { ok: false, error: 'failed' };
    revalidateVocabularyPaths();
    return {
      ok: true,
      wordId: resolvedWord.id,
      cardId: (retry as unknown as { id: string }).id,
      alreadySaved: true,
    };
  }

  revalidateVocabularyPaths();
  return {
    ok: true,
    wordId: resolvedWord.id,
    cardId: (insertedCard as unknown as { id: string }).id,
    alreadySaved: false,
  };
}
