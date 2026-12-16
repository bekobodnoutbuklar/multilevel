import type {
  CefrLevel,
  StudentVocabulary,
  VocabRating,
  VocabState,
  VocabularyWord,
} from '@/types/domain';

export type VocabSourceType = 'library' | 'article' | 'podcast' | 'mock_exam' | 'manual';

/**
 * One card rendered by the vocabulary runner.
 *
 * - `batch` mode: `id` is the `vocabulary_daily_assignments.id`.
 * - `revision` mode: `id` is the `student_vocabulary.id` of a due card.
 */
export interface RunnerItem {
  id: string;
  kind: 'new' | 'review';
  word: VocabularyWord;
  cardId: string | null;
  status: VocabState | null;
}

export interface DailyBatchView {
  date: string;
  /** Pending, not-suspended cards to study now. */
  items: RunnerItem[];
  completed: number;
  total: number;
  newTotal: number;
  reviewTotal: number;
  newTarget: number;
  reviewTarget: number;
  newShortage: number;
  reviewShortage: number;
  hasShortage: boolean;
}

export interface WordListRow {
  card: StudentVocabulary;
  word: VocabularyWord;
}

export type VocabularyListStatus =
  | 'all'
  | 'learning'
  | 'review'
  | 'mastered'
  | 'suspended'
  | 'difficult';

export interface VocabularyPageData {
  rows: WordListRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface VocabularyStats {
  totalCards: number;
  learning: number;
  review: number;
  mastered: number;
  suspended: number;
  dueNow: number;
  totalReviews: number;
  correct: number;
  incorrect: number;
  lapses: number;
  retention: number;
  averageEase: number;
  averageInterval: number;
  libraryTotal: number;
  sourcesCount: number;
}

export interface SourceWordGroup {
  id: string;
  sourceType: VocabSourceType;
  title: string;
  url: string | null;
  createdAt: string;
  words: Array<{
    id: string;
    word: string;
    translation_uz: string;
    cefr_level: CefrLevel;
  }>;
}

export interface DueRevisionView {
  items: RunnerItem[];
  totalDue: number;
}

// ------------------------------------------------------------ server actions

export interface RateVocabularyInput {
  /** Daily-batch mode: `vocabulary_daily_assignments.id`. */
  assignmentId?: string;
  /** Revision mode: `student_vocabulary.id`. */
  studentVocabularyId?: string;
  rating: VocabRating;
}

export interface RateVocabularyResult {
  ok: boolean;
  error?: string;
  outcome?: {
    status: VocabState;
    intervalDays: number;
    easeFactor: number;
    nextReviewAt: string;
    correct: boolean;
  };
}

export interface SaveVocabularyWordInput {
  word: string;
  /** Required only when the word is not yet present in the shared library. */
  translationUz?: string;
  definitionEn?: string;
  exampleSentence?: string;
  partOfSpeech?: string;
  cefrLevel?: CefrLevel;
  phonetic?: string;
  topic?: string;
  source?: {
    type?: VocabSourceType;
    title?: string;
    url?: string;
    materialId?: string;
  };
}

export interface SaveVocabularyWordResult {
  ok: boolean;
  error?: string;
  alreadySaved?: boolean;
  wordId?: string;
}
