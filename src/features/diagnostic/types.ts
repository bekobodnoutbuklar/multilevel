import type { QuestionOption, QuestionType } from '@/types/domain';

export interface DiagnosticQuestionView {
  id: string;
  prompt: string;
  questionType: QuestionType;
  options: QuestionOption[];
  points: number;
  sortOrder: number;
}

export interface DiagnosticAnswerValue {
  selectedOptionIds: string[];
  answerText: string;
}

export interface ReadingSectionView {
  title: string;
  excerpt: string | null;
  body: string;
  level: string;
  estimatedMinutes: number;
  questions: DiagnosticQuestionView[];
}

export interface ListeningSectionView {
  title: string;
  description: string | null;
  audioUrl: string | null;
  transcript: string | null;
  allowTranscript: boolean;
  questions: DiagnosticQuestionView[];
}

export interface WritingSectionView {
  id: string;
  title: string;
  prompt: string;
  instructions: string | null;
  minWords: number;
  maxWords: number;
  timeLimitMinutes: number;
}

export interface SpeakingSectionView {
  id: string;
  title: string;
  prompt: string;
  instructions: string | null;
  preparationSeconds: number;
  speakingSeconds: number;
}
