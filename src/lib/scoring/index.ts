import type { CefrLevel, QuestionType } from '@/types/domain';
import { normalizeWord, percentage } from '@/lib/utils/text';

export interface ScorableQuestion {
  id: string;
  question_type: QuestionType;
  correct_option_ids: string[];
  points: number;
}

export interface SubmittedAnswer {
  contentId: string;
  selectedOptionIds: string[];
  answerText: string | null;
}

export interface QuestionScore {
  questionId: string;
  isCorrect: boolean;
  points: number;
  maxPoints: number;
  answered: boolean;
}

const OBJECTIVE_TYPES: ReadonlySet<QuestionType> = new Set<QuestionType>([
  'multiple_choice',
  'true_false_not_given',
  'matching',
]);

function sameSelection(selected: string[], correct: string[]): boolean {
  const selectedSet = new Set(selected.map((value) => value.trim().toLowerCase()).filter(Boolean));
  const correctSet = new Set(correct.map((value) => value.trim().toLowerCase()).filter(Boolean));
  if (correctSet.size === 0) return false;
  if (selectedSet.size !== correctSet.size) return false;
  for (const value of selectedSet) {
    if (!correctSet.has(value)) return false;
  }
  return true;
}

/**
 * Scores one objective question server-side.
 *
 * Objective questions use exact option matching. Gap-fill and short-answer
 * questions compare normalised text against the accepted answers stored in
 * `correct_option_ids` (multiple accepted spellings are supported).
 */
export function scoreQuestion(
  question: ScorableQuestion,
  answer: SubmittedAnswer | undefined,
): QuestionScore {
  const maxPoints = Math.max(0, question.points);
  if (!answer) {
    return {
      questionId: question.id,
      isCorrect: false,
      points: 0,
      maxPoints,
      answered: false,
    };
  }

  const answered =
    answer.selectedOptionIds.filter(Boolean).length > 0 ||
    (answer.answerText ?? '').trim().length > 0;

  if (!answered) {
    return {
      questionId: question.id,
      isCorrect: false,
      points: 0,
      maxPoints,
      answered: false,
    };
  }

  let isCorrect = false;

  if (OBJECTIVE_TYPES.has(question.question_type)) {
    isCorrect = sameSelection(answer.selectedOptionIds, question.correct_option_ids);
  } else {
    const provided = normalizeWord(answer.answerText ?? '');
    const accepted = question.correct_option_ids
      .map((value) => normalizeWord(value))
      .filter(Boolean);
    isCorrect = provided.length > 0 && accepted.includes(provided);
  }

  return {
    questionId: question.id,
    isCorrect,
    points: isCorrect ? maxPoints : 0,
    maxPoints,
    answered: true,
  };
}

export interface AttemptScore {
  rawScore: number;
  maxScore: number;
  percentage: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  perQuestion: QuestionScore[];
}

export function scoreAttempt(
  questions: ScorableQuestion[],
  answers: SubmittedAnswer[],
): AttemptScore {
  const answerByContent = new Map(answers.map((answer) => [answer.contentId, answer]));

  const perQuestion = questions.map((question) =>
    scoreQuestion(question, answerByContent.get(question.id)),
  );

  const rawScore = perQuestion.reduce((sum, item) => sum + item.points, 0);
  const maxScore = perQuestion.reduce((sum, item) => sum + item.maxPoints, 0);

  return {
    rawScore: Math.round(rawScore * 100) / 100,
    maxScore: Math.round(maxScore * 100) / 100,
    percentage: percentage(rawScore, maxScore),
    correct: perQuestion.filter((item) => item.isCorrect).length,
    incorrect: perQuestion.filter((item) => item.answered && !item.isCorrect).length,
    unanswered: perQuestion.filter((item) => !item.answered).length,
    perQuestion,
  };
}

export interface LevelBand {
  min: number;
  level: CefrLevel;
}

/**
 * Internal, administrator-configurable percentage → CEFR mapping.
 * This is NOT an official Multilevel conversion table.
 */
export const DEFAULT_LEVEL_BANDS: readonly LevelBand[] = [
  { min: 0, level: 'A1' },
  { min: 35, level: 'A2' },
  { min: 50, level: 'B1' },
  { min: 65, level: 'B2' },
  { min: 80, level: 'C1' },
  { min: 92, level: 'C2' },
];

export function levelFromPercentage(
  value: number | null | undefined,
  bands: readonly LevelBand[] = DEFAULT_LEVEL_BANDS,
): CefrLevel {
  const safe = Number.isFinite(value ?? NaN) ? Number(value) : 0;
  const sorted = [...bands].sort((a, b) => a.min - b.min);
  let level: CefrLevel = sorted[0]?.level ?? 'A1';
  for (const band of sorted) {
    if (safe >= band.min) level = band.level;
  }
  return level;
}

/** Parses the JSON stored in `system_settings.score_level_mapping`. */
export function parseLevelBands(value: unknown): LevelBand[] {
  if (!value || typeof value !== 'object') return [...DEFAULT_LEVEL_BANDS];
  const bands = (value as { bands?: unknown }).bands;
  if (!Array.isArray(bands)) return [...DEFAULT_LEVEL_BANDS];

  const parsed: LevelBand[] = [];
  for (const entry of bands) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const min = Number(record.min);
    const level = record.level;
    if (
      Number.isFinite(min) &&
      (level === 'A1' || level === 'A2' || level === 'B1' || level === 'B2' || level === 'C1' || level === 'C2')
    ) {
      parsed.push({ min, level });
    }
  }
  return parsed.length > 0 ? parsed : [...DEFAULT_LEVEL_BANDS];
}

// ---------------------------------------------------------------------------
// Writing / speaking: criteria are scored by a human evaluator. These helpers
// only combine the evaluator's bands — they never generate an assessment.
// ---------------------------------------------------------------------------

export interface RubricDefinition {
  code: string;
  weight: number;
  maxBand: number;
}

export interface CriterionInput {
  code: string;
  band: number;
}

export interface CombinedBand {
  overallBand: number;
  weightedSum: number;
  totalWeight: number;
  valid: boolean;
  missingCodes: string[];
}

export function combineCriteria(
  criteria: CriterionInput[],
  rubrics: RubricDefinition[],
): CombinedBand {
  const byCode = new Map(criteria.map((item) => [item.code, item]));
  const missingCodes: string[] = [];
  let weightedSum = 0;
  let totalWeight = 0;

  for (const rubric of rubrics) {
    const criterion = byCode.get(rubric.code);
    if (!criterion || !Number.isFinite(criterion.band)) {
      missingCodes.push(rubric.code);
      continue;
    }
    const band = Math.min(rubric.maxBand, Math.max(0, criterion.band));
    weightedSum += band * rubric.weight;
    totalWeight += rubric.weight;
  }

  const overallBand =
    totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 2) / 2 : 0;

  return {
    overallBand,
    weightedSum,
    totalWeight,
    valid: missingCodes.length === 0,
    missingCodes,
  };
}

/** Maps a 0-9 band onto the internal percentage scale used by the planner. */
export function bandToPercentage(band: number, maxBand = 9): number {
  if (!Number.isFinite(band) || maxBand <= 0) return 0;
  return Math.round(Math.min(100, Math.max(0, (band / maxBand) * 100)));
}
