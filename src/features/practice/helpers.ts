import type { QuestionType } from '@/types/domain';

export function isTextQuestionType(type: QuestionType | string): boolean {
  return type === 'gap_fill' || type === 'short_answer';
}

export function isMultiSelectQuestionType(type: QuestionType | string): boolean {
  return type === 'matching';
}
