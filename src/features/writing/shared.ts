import type { TranslationKey } from '@/lib/i18n';
import type { SubmissionStatus } from '@/types/domain';

/** Client-safe helpers shared by the writing list, workspace and history UI. */

export type WritingBadgeVariant =
  | 'default'
  | 'secondary'
  | 'outline'
  | 'gold'
  | 'success'
  | 'danger'
  | 'blue'
  | 'muted';

export function taskTypeLabelKey(taskType: 'task1' | 'task2'): TranslationKey {
  return taskType === 'task1' ? 'writing.taskType1' : 'writing.taskType2';
}

export function submissionStatusLabelKey(status: SubmissionStatus): TranslationKey {
  switch (status) {
    case 'draft':
      return 'writing.draft';
    case 'submitted':
    case 'under_review':
      return 'writing.awaitingReview';
    case 'reviewed':
      return 'writing.reviewed';
    case 'returned':
      return 'writing.returned';
    default:
      return 'common.status';
  }
}

export function submissionStatusVariant(status: SubmissionStatus): WritingBadgeVariant {
  switch (status) {
    case 'draft':
      return 'gold';
    case 'submitted':
    case 'under_review':
      return 'blue';
    case 'reviewed':
      return 'success';
    case 'returned':
      return 'danger';
    default:
      return 'muted';
  }
}

/** A submission can be revised once a human evaluator has released feedback. */
export function isRevisionEligibleStatus(status: SubmissionStatus): boolean {
  return status === 'reviewed' || status === 'returned';
}

/** Formats a Multilevel band value with one decimal, or a dash when absent. */
export function formatBand(value: number | string | null | undefined): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return numeric.toFixed(1);
}

/**
 * Static Uzbek criterion names used as a fallback if `assessment_rubrics` is
 * unavailable. Mirrors the seeded rubric rows in `0007_seed_content.sql`.
 */
export const FALLBACK_WRITING_CRITERIA: Readonly<
  Record<string, { name_uz: string; max_band: number }>
> = {
  task_achievement: { name_uz: 'Vazifani bajarish', max_band: 9 },
  coherence_cohesion: { name_uz: 'Izchillik va bog‘lanish', max_band: 9 },
  lexical_resource: { name_uz: 'Leksik boylik', max_band: 9 },
  grammatical_range: { name_uz: 'Grammatik qamrov va aniqlik', max_band: 9 },
};
