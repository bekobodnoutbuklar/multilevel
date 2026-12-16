import type { QuestionType, Skill } from '@/types/domain';

export interface PracticeOption {
  id: string;
  text: string;
}

export interface PracticeQuestionView {
  id: string;
  prompt: string;
  question_type: QuestionType;
  options: PracticeOption[];
  points: number;
  sort_order: number;
}

export interface PracticeReviewItem {
  question_id: string;
  prompt: string;
  question_type: QuestionType;
  options: PracticeOption[];
  correct_option_ids: string[];
  explanation: string | null;
  selected_option_ids: string[];
  answer_text: string | null;
  is_correct: boolean;
  points: number;
  max_points: number;
}

export interface PracticeReview {
  attempt_id: string;
  skill: Skill;
  score: number;
  max_score: number;
  percentage: number | null;
  submitted_at: string | null;
  items: PracticeReviewItem[];
}

export interface PracticeAttemptRow {
  id: string;
  user_id: string;
  skill: Skill;
  content_type: 'reading_passage' | 'listening_material';
  content_id: string;
  status: 'in_progress' | 'submitted' | 'expired';
  started_at: string;
  submitted_at: string | null;
  duration_seconds: number;
  score: number;
  max_score: number;
  percentage: number | null;
}

/** Parses the JSONB `options` column defensively. */
export function normalizeOptions(value: unknown): PracticeOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id : null;
      const text = typeof record.text === 'string' ? record.text : null;
      if (!id || !text) return null;
      return { id, text };
    })
    .filter((item): item is PracticeOption => item !== null)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })) as PracticeOption[];
}

export function normalizeQuestion(row: {
  id: string;
  prompt: string;
  question_type: string;
  options: unknown;
  points: number | string;
  sort_order: number;
}): PracticeQuestionView {
  return {
    id: row.id,
    prompt: row.prompt,
    question_type: row.question_type as QuestionType,
    options: normalizeOptions(row.options),
    points: Number(row.points) || 0,
    sort_order: row.sort_order,
  };
}
