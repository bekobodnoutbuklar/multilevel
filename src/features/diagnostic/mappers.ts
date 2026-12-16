import type { QuestionOption, QuestionType } from '@/types/domain';

interface RawQuestion {
  id: string;
  prompt: string;
  question_type: string;
  options: unknown;
  points: number | string;
  sort_order: number;
}

export interface MappedQuestion {
  id: string;
  prompt: string;
  questionType: QuestionType;
  options: QuestionOption[];
  points: number;
  sortOrder: number;
}

export function mapOptions(value: unknown): QuestionOption[] {
  if (!Array.isArray(value)) return [];
  const options: QuestionOption[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id === 'string' && typeof record.text === 'string') {
      options.push({ id: record.id, text: record.text });
    }
  }
  return options;
}

export function mapQuestions(rows: unknown): MappedQuestion[] {
  if (!Array.isArray(rows)) return [];
  return (rows as RawQuestion[])
    .map((row) => ({
      id: row.id,
      prompt: row.prompt,
      questionType: row.question_type as QuestionType,
      options: mapOptions(row.options),
      points: Number(row.points) || 0,
      sortOrder: row.sort_order,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
