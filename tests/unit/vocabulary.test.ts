import { describe, expect, it } from 'vitest';

import {
  buildDailyBatch,
  dedupeByNormalized,
  hashSeed,
  seededShuffle,
  sortByLevelPriority,
} from '@/lib/vocabulary/daily';
import { initialCardState, isDue, retentionRate, reviewCard } from '@/lib/vocabulary/sm2';

describe('reviewCard (SM-2 inspired)', () => {
  const now = new Date('2026-03-15T10:00:00Z');

  it('graduates the first successful review to one day', () => {
    const result = reviewCard(initialCardState(), 'good', now);
    expect(result.intervalDays).toBe(1);
    expect(result.repetitions).toBe(1);
    expect(result.correct).toBe(true);
    expect(result.nextReviewAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it('extends the interval on repeated success', () => {
    let state = initialCardState();
    const first = reviewCard(state, 'good', now);
    state = { repetitions: first.repetitions, easeFactor: first.easeFactor, intervalDays: first.intervalDays };
    const second = reviewCard(state, 'good', now);
    state = { repetitions: second.repetitions, easeFactor: second.easeFactor, intervalDays: second.intervalDays };
    const third = reviewCard(state, 'good', now);
    expect(second.intervalDays).toBeGreaterThan(first.intervalDays);
    expect(third.intervalDays).toBeGreaterThan(second.intervalDays);
  });

  it('schedules an "easy" review further out than a "good" review', () => {
    const base = { repetitions: 3, easeFactor: 2.5, intervalDays: 10 };
    const good = reviewCard(base, 'good', now);
    const easy = reviewCard(base, 'easy', now);
    expect(easy.intervalDays).toBeGreaterThan(good.intervalDays);
  });

  it('schedules a "hard" review sooner than a "good" review', () => {
    const base = { repetitions: 3, easeFactor: 2.5, intervalDays: 10 };
    const hard = reviewCard(base, 'hard', now);
    const good = reviewCard(base, 'good', now);
    expect(hard.intervalDays).toBeLessThan(good.intervalDays);
  });

  it('resets repetitions after "again" and retries the same day', () => {
    const result = reviewCard({ repetitions: 4, easeFactor: 2.5, intervalDays: 20 }, 'again', now);
    expect(result.repetitions).toBe(0);
    expect(result.intervalDays).toBe(0);
    expect(result.lapsed).toBe(true);
    expect(result.nextReviewAt.getTime()).toBeLessThan(now.getTime() + 86_400_000);
  });

  it('never drops the ease factor below the configured floor', () => {
    let state = { repetitions: 2, easeFactor: 1.35, intervalDays: 5 };
    for (let index = 0; index < 10; index += 1) {
      const result = reviewCard(state, 'again', now);
      state = {
        repetitions: result.repetitions,
        easeFactor: result.easeFactor,
        intervalDays: result.intervalDays,
      };
    }
    expect(state.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it('marks long intervals as mastered', () => {
    const result = reviewCard({ repetitions: 6, easeFactor: 2.8, intervalDays: 50 }, 'easy', now);
    expect(result.status).toBe('mastered');
    expect(result.intervalDays).toBeGreaterThanOrEqual(60);
  });

  it('treats invalid starting state defensively', () => {
    const result = reviewCard({ repetitions: -1, easeFactor: Number.NaN, intervalDays: -5 }, 'good', now);
    expect(result.repetitions).toBe(1);
    expect(result.intervalDays).toBeGreaterThan(0);
    expect(result.easeFactor).toBeGreaterThanOrEqual(1.3);
  });
});

describe('isDue and retentionRate', () => {
  it('treats missing review dates as due', () => {
    expect(isDue(null)).toBe(true);
  });

  it('compares review dates against now', () => {
    const now = new Date('2026-03-15T10:00:00Z');
    expect(isDue('2026-03-14T10:00:00Z', now)).toBe(true);
    expect(isDue('2026-03-16T10:00:00Z', now)).toBe(false);
  });

  it('computes retention percentages', () => {
    expect(retentionRate(8, 2)).toBe(80);
    expect(retentionRate(0, 0)).toBe(0);
  });
});

describe('seededShuffle', () => {
  it('is deterministic for the same seed', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    expect(seededShuffle(items, 'user:2026-03-15')).toEqual(
      seededShuffle(items, 'user:2026-03-15'),
    );
  });

  it('varies between seeds', () => {
    const items = Array.from({ length: 30 }, (_, index) => `w${index}`);
    const a = seededShuffle(items, 'seed-a').join(',');
    const b = seededShuffle(items, 'seed-b').join(',');
    expect(a).not.toBe(b);
  });

  it('does not mutate the input', () => {
    const items = ['a', 'b', 'c'];
    seededShuffle(items, 'x');
    expect(items).toEqual(['a', 'b', 'c']);
  });

  it('hashes consistently', () => {
    expect(hashSeed('abc')).toBe(hashSeed('abc'));
    expect(hashSeed('abc')).not.toBe(hashSeed('abd'));
  });
});

describe('dedupeByNormalized', () => {
  it('removes case and punctuation duplicates', () => {
    const result = dedupeByNormalized([
      { id: '1', word: 'Analyse' },
      { id: '2', word: 'analyse.' },
      { id: '3', word: 'analyse' },
      { id: '4', word: 'coherent' },
    ]);
    expect(result.map((item) => item.id)).toEqual(['1', '4']);
  });

  it('drops empty values', () => {
    expect(dedupeByNormalized([{ id: '1', word: '   ' }])).toHaveLength(0);
  });
});

describe('buildDailyBatch', () => {
  const candidates = Array.from({ length: 25 }, (_, index) => ({
    id: `w${index}`,
    normalized: `word${index}`,
    cefrLevel: 'C1' as const,
  }));

  it('returns exactly the requested number of new words when available', () => {
    const batch = buildDailyBatch({
      newCandidates: candidates,
      dueReviewIds: ['r1', 'r2', 'r3'],
      newTarget: 10,
      reviewTarget: 10,
      seed: 'u:2026-03-15',
    });
    expect(batch.newWordIds).toHaveLength(10);
    expect(batch.reviewIds).toHaveLength(3);
    expect(batch.newShortage).toBe(0);
    expect(batch.reviewShortage).toBe(7);
    expect(batch.hasShortage).toBe(true);
  });

  it('never serves the same word twice', () => {
    const batch = buildDailyBatch({
      newCandidates: [...candidates, ...candidates],
      dueReviewIds: [],
      newTarget: 10,
      reviewTarget: 0,
      seed: 'seed',
    });
    expect(new Set(batch.newWordIds).size).toBe(batch.newWordIds.length);
  });

  it('never serves an already learned word as new', () => {
    const batch = buildDailyBatch({
      newCandidates: candidates,
      dueReviewIds: [],
      newTarget: 10,
      reviewTarget: 0,
      seed: 'seed',
      excludedWordIds: candidates.map((item) => item.id),
    });
    expect(batch.newWordIds).toHaveLength(0);
    expect(batch.newShortage).toBe(10);
  });

  it('reports a shortage instead of fabricating words', () => {
    const batch = buildDailyBatch({
      newCandidates: candidates.slice(0, 3),
      dueReviewIds: ['r1'],
      newTarget: 10,
      reviewTarget: 10,
      seed: 'seed',
    });
    expect(batch.newWordIds).toHaveLength(3);
    expect(batch.newShortage).toBe(7);
    expect(batch.reviewShortage).toBe(9);
  });

  it('is stable for the same seed and date', () => {
    const args = {
      newCandidates: candidates,
      dueReviewIds: ['r1', 'r2'],
      newTarget: 10,
      reviewTarget: 10,
      seed: 'user-1:2026-03-15',
    };
    expect(buildDailyBatch(args).newWordIds).toEqual(buildDailyBatch(args).newWordIds);
  });

  it('handles an empty library without crashing', () => {
    const batch = buildDailyBatch({
      newCandidates: [],
      dueReviewIds: [],
      newTarget: 10,
      reviewTarget: 10,
      seed: 'seed',
    });
    expect(batch.newWordIds).toHaveLength(0);
    expect(batch.hasShortage).toBe(true);
  });
});

describe('sortByLevelPriority', () => {
  it('prefers C1 words first', () => {
    const sorted = sortByLevelPriority([
      { cefrLevel: 'B1' as const },
      { cefrLevel: 'C1' as const },
      { cefrLevel: 'C2' as const },
    ]);
    expect(sorted.map((item) => item.cefrLevel)).toEqual(['C1', 'C2', 'B1']);
  });
});
