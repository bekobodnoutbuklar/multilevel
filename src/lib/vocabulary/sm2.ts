import type { VocabRating, VocabState } from '@/types/domain';

/**
 * Spaced repetition scheduler inspired by SM-2.
 *
 * The algorithm is deliberately simple, deterministic and fully inspectable:
 * every input maps to exactly one output, and no model or external service is
 * involved. Administrators can tune the parameters from system_settings.
 */
export interface Sm2Config {
  initialEase: number;
  minEase: number;
  maxEase: number;
  easyBonus: number;
  hardPenalty: number;
  lapsePenalty: number;
  graduatingInterval: number;
  masteredIntervalDays: number;
  maxIntervalDays: number;
}

export const DEFAULT_SM2_CONFIG: Sm2Config = {
  initialEase: 2.5,
  minEase: 1.3,
  maxEase: 5,
  easyBonus: 1.3,
  hardPenalty: 0.15,
  lapsePenalty: 0.2,
  graduatingInterval: 2,
  masteredIntervalDays: 60,
  maxIntervalDays: 365,
};

export interface VocabCardState {
  repetitions: number;
  easeFactor: number;
  intervalDays: number;
}

export interface ReviewOutcome extends VocabCardState {
  nextReviewAt: Date;
  status: VocabState;
  quality: number;
  correct: boolean;
  lapsed: boolean;
}

const RATING_QUALITY: Record<VocabRating, number> = {
  again: 0,
  hard: 3,
  good: 4,
  easy: 5,
};

function clampEase(value: number, config: Sm2Config): number {
  const rounded = Math.round(value * 100) / 100;
  return Math.min(config.maxEase, Math.max(config.minEase, rounded));
}

function clampInterval(days: number, config: Sm2Config): number {
  return Math.min(config.maxIntervalDays, Math.max(0, Math.round(days)));
}

export function reviewCard(
  state: VocabCardState,
  rating: VocabRating,
  now: Date = new Date(),
  configInput: Partial<Sm2Config> = {},
): ReviewOutcome {
  const config: Sm2Config = { ...DEFAULT_SM2_CONFIG, ...configInput };
  const quality = RATING_QUALITY[rating];

  const easeBefore = Number.isFinite(state.easeFactor)
    ? state.easeFactor
    : config.initialEase;
  const previousInterval = Math.max(0, state.intervalDays);

  if (rating === 'again') {
    const ease = clampEase(easeBefore - config.lapsePenalty, config);
    const nextReviewAt = new Date(now.getTime() + 10 * 60 * 1000);
    return {
      repetitions: 0,
      easeFactor: ease,
      intervalDays: 0,
      nextReviewAt,
      status: 'learning',
      quality,
      correct: false,
      lapsed: true,
    };
  }

  const easeAfterSm2 = easeBefore + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  let ease = clampEase(easeAfterSm2, config);

  if (rating === 'hard') {
    ease = clampEase(ease - config.hardPenalty, config);
  } else if (rating === 'easy') {
    ease = clampEase(ease + 0.1, config);
  }

  const repetitions = Math.max(0, state.repetitions) + 1;

  let interval: number;
  if (previousInterval <= 0) {
    interval = 1;
  } else if (state.repetitions <= 1) {
    interval = config.graduatingInterval;
  } else {
    interval = Math.round(previousInterval * ease);
  }

  if (rating === 'easy') interval = Math.round(interval * config.easyBonus);
  if (rating === 'hard') interval = Math.round(interval * 0.8);

  interval = Math.max(1, clampInterval(interval, config));

  const status: VocabState = interval >= config.masteredIntervalDays ? 'mastered' : 'review';
  const nextReviewAt = new Date(now.getTime() + interval * 86_400_000);

  return {
    repetitions,
    easeFactor: ease,
    intervalDays: interval,
    nextReviewAt,
    status,
    quality,
    correct: true,
    lapsed: false,
  };
}

export function isDue(nextReviewAt: string | Date | null, now: Date = new Date()): boolean {
  if (!nextReviewAt) return true;
  const date = typeof nextReviewAt === 'string' ? new Date(nextReviewAt) : nextReviewAt;
  if (Number.isNaN(date.getTime())) return true;
  return date.getTime() <= now.getTime();
}

/** Retention = successful reviews / all reviews, in percent. */
export function retentionRate(correct: number, incorrect: number): number {
  const total = correct + incorrect;
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

export function initialCardState(configInput: Partial<Sm2Config> = {}): VocabCardState {
  const config = { ...DEFAULT_SM2_CONFIG, ...configInput };
  return { repetitions: 0, easeFactor: config.initialEase, intervalDays: 0 };
}
