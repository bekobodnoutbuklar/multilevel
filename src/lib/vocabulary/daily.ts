import type { CefrLevel } from '@/types/domain';
import { normalizeWord } from '@/lib/utils/text';

export interface NewWordCandidate {
  id: string;
  normalized: string;
  cefrLevel: CefrLevel;
  topic?: string;
}

export interface DailyBatchInput {
  /** Words the student has never been shown as new. */
  newCandidates: NewWordCandidate[];
  /** Stable ordering of due review cards (student_vocabulary ids). */
  dueReviewIds: string[];
  newTarget: number;
  reviewTarget: number;
  /** Deterministic seed, typically `${userId}:${isoDate}`. */
  seed: string;
  /** Words that must never be served as new (defensive dedupe). */
  excludedWordIds?: string[];
}

export interface DailyBatch {
  newWordIds: string[];
  newWordCandidates: NewWordCandidate[];
  reviewIds: string[];
  newTarget: number;
  reviewTarget: number;
  newShortage: number;
  reviewShortage: number;
  hasShortage: boolean;
}

/** Deterministic 32-bit hash (FNV-1a). */
export function hashSeed(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic shuffle: the same seed always produces the same order, so a
 * student sees a stable batch for the whole day even after a page reload.
 */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  const result = [...items];
  const random = mulberry32(hashSeed(seed));
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const current = result[index];
    const other = result[swapIndex];
    if (current === undefined || other === undefined) continue;
    result[index] = other;
    result[swapIndex] = current;
  }
  return result;
}

/** Removes duplicates by normalised headword, keeping the first occurrence. */
export function dedupeByNormalized<T extends { normalized?: string; word?: string }>(
  items: T[],
): T[] {
  const seen = new Set<string>();
  const output: T[] = [];
  for (const item of items) {
    const key = normalizeWord(item.normalized ?? item.word ?? '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

/**
 * Builds the day's vocabulary batch.
 *
 * Invariants:
 *  - a word never appears twice in the same batch;
 *  - excluded (already learned) words are never offered as new;
 *  - shortages are reported instead of fabricating words;
 *  - output is stable for a given seed.
 */
export function buildDailyBatch(input: DailyBatchInput): DailyBatch {
  const excluded = new Set(input.excludedWordIds ?? []);
  const uniqueCandidates = dedupeByNormalized(input.newCandidates).filter(
    (candidate) => !excluded.has(candidate.id),
  );

  const eligible = seededShuffle(uniqueCandidates, input.seed).slice(
    0,
    Math.max(0, input.newTarget),
  );

  const reviewIds = Array.from(new Set(input.dueReviewIds)).slice(
    0,
    Math.max(0, input.reviewTarget),
  );

  return {
    newWordIds: eligible.map((candidate) => candidate.id),
    newWordCandidates: eligible,
    reviewIds,
    newTarget: input.newTarget,
    reviewTarget: input.reviewTarget,
    newShortage: Math.max(0, input.newTarget - eligible.length),
    reviewShortage: Math.max(0, input.reviewTarget - reviewIds.length),
    hasShortage:
      input.newTarget > eligible.length || input.reviewTarget > reviewIds.length,
  };
}

/** Merge newly saved words with the existing exclusion list. */
export function mergeExclusions(existing: Iterable<string>, added: Iterable<string>): Set<string> {
  const set = new Set(existing);
  for (const value of added) set.add(value);
  return set;
}

export const VOCAB_LEVEL_PRIORITY: readonly CefrLevel[] = ['C1', 'B2', 'C2', 'B1', 'A2', 'A1'];

export function sortByLevelPriority<T extends { cefrLevel: CefrLevel }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aIndex = VOCAB_LEVEL_PRIORITY.indexOf(a.cefrLevel);
    const bIndex = VOCAB_LEVEL_PRIORITY.indexOf(b.cefrLevel);
    return (aIndex < 0 ? 99 : aIndex) - (bIndex < 0 ? 99 : bIndex);
  });
}
