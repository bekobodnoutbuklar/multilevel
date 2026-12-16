import type { TranslationKey } from '@/lib/i18n';
import type { SubmissionStatus } from '@/types/domain';

/** Client-safe helpers shared by the speaking list, recorder and history UI. */

export type SpeakingBadgeVariant =
  | 'default'
  | 'secondary'
  | 'outline'
  | 'gold'
  | 'success'
  | 'danger'
  | 'blue'
  | 'muted';

export function recordingStatusLabelKey(status: SubmissionStatus): TranslationKey {
  switch (status) {
    case 'draft':
      return 'speaking.draft';
    case 'submitted':
    case 'under_review':
      return 'speaking.awaitingReview';
    case 'reviewed':
      return 'speaking.reviewed';
    case 'returned':
      return 'speaking.returned';
    default:
      return 'common.status';
  }
}

export function recordingStatusVariant(status: SubmissionStatus): SpeakingBadgeVariant {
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

export function formatBand(value: number | string | null | undefined): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return numeric.toFixed(1);
}

/** "1.2 MB" style size label for recorded audio. */
export function formatFileSize(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(0)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}

/** Allowed upload MIME types — mirrors the `recordings` bucket configuration. */
export const ALLOWED_RECORDING_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/x-m4a',
] as const;

export type AllowedRecordingMime = (typeof ALLOWED_RECORDING_MIME_TYPES)[number];

/** Maximum recording upload size in bytes (25 MB, mirrors the bucket limit). */
export const MAX_RECORDING_BYTES = 26_214_400;

/**
 * Static Uzbek criterion names used as a fallback if `assessment_rubrics` is
 * unavailable. Mirrors the seeded rubric rows in `0007_seed_content.sql`.
 */
export const FALLBACK_SPEAKING_CRITERIA: Readonly<
  Record<string, { name_uz: string; max_band: number }>
> = {
  fluency_coherence: { name_uz: 'Ravonlik va izchillik', max_band: 9 },
  lexical_resource: { name_uz: 'Leksik boylik', max_band: 9 },
  grammatical_range: { name_uz: 'Grammatik qamrov va aniqlik', max_band: 9 },
  pronunciation: { name_uz: 'Talaffuz', max_band: 9 },
};
