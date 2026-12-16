/**
 * Strongly typed domain models mirroring the SQL schema in supabase/migrations.
 * These are the types used by features, services and UI components.
 */

export type Skill = 'reading' | 'listening' | 'writing' | 'speaking';
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type PersonalityMode = 'kind' | 'serious' | 'cheerful';
export type UserRole = 'student' | 'admin';

export type AssessmentStatus =
  | 'draft'
  | 'in_progress'
  | 'submitted'
  | 'auto_scored'
  | 'awaiting_review'
  | 'reviewed'
  | 'expired';

export type PlanTaskStatus = 'pending' | 'in_progress' | 'completed' | 'skipped';

export type ActivityType =
  | 'reading'
  | 'listening'
  | 'writing'
  | 'speaking'
  | 'vocabulary_new'
  | 'vocabulary_review'
  | 'revision'
  | 'mock_exam';

export type QuestionType =
  | 'multiple_choice'
  | 'true_false_not_given'
  | 'matching'
  | 'gap_fill'
  | 'short_answer';

export type ContentStatus = 'draft' | 'published' | 'archived';
export type AttemptStatus = 'in_progress' | 'submitted' | 'expired' | 'graded';
export type SubmissionStatus = 'draft' | 'submitted' | 'under_review' | 'reviewed' | 'returned';
export type VocabRating = 'again' | 'hard' | 'good' | 'easy';
export type VocabState = 'new' | 'learning' | 'review' | 'mastered' | 'suspended';
export type MaterialType = 'article' | 'podcast';
export type ExamType = 'reading' | 'listening' | 'writing' | 'speaking' | 'full';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  timezone: string;
  locale: 'uz' | 'en';
  onboarding_completed_at: string | null;
  diagnostic_completed_at: string | null;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserPreference {
  user_id: string;
  personality_mode: PersonalityMode;
  daily_reminder_enabled: boolean;
  reminder_time: string;
  reduced_motion: boolean;
  updated_at: string;
}

export interface StudentAvailability {
  id: string;
  user_id: string;
  day_of_week: number;
  is_available: boolean;
  minutes: number;
  start_time: string;
}

export interface StudentTarget {
  user_id: string;
  current_level: CefrLevel | null;
  target_level: CefrLevel;
  self_assessed_level: CefrLevel | null;
  exam_date: string | null;
  weekly_goal_minutes: number;
}

export interface SkillAssessment {
  id: string;
  user_id: string;
  skill: Skill;
  source: 'diagnostic' | 'mock_exam' | 'practice' | 'manual';
  source_id: string | null;
  raw_score: number;
  max_score: number;
  percentage: number | null;
  level: CefrLevel | null;
  status: AssessmentStatus;
  evaluator_id: string | null;
  notes: string | null;
  assessed_at: string;
  created_at: string;
}

export interface DiagnosticAttempt {
  id: string;
  user_id: string;
  status: AssessmentStatus;
  started_at: string;
  submitted_at: string | null;
  expires_at: string | null;
  reading_score: number;
  reading_max: number;
  listening_score: number;
  listening_max: number;
  total_score: number;
  max_score: number;
  percentage: number | null;
}

export interface DiagnosticAnswer {
  id: string;
  attempt_id: string;
  user_id: string;
  skill: Skill;
  content_id: string | null;
  answer_text: string | null;
  selected_option_ids: string[];
  is_correct: boolean | null;
  points: number;
  max_points: number;
}

export interface ReadingPassage {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  body: string;
  cefr_level: CefrLevel;
  topic: string;
  word_count: number;
  estimated_minutes: number;
  is_diagnostic: boolean;
  status: ContentStatus;
  created_at: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface ReadingQuestion {
  id: string;
  passage_id: string;
  prompt: string;
  question_type: QuestionType;
  options: QuestionOption[];
  points: number;
  sort_order: number;
}

export interface ListeningMaterial {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  audio_url: string | null;
  transcript: string | null;
  cefr_level: CefrLevel;
  topic: string;
  duration_seconds: number;
  allow_transcript: boolean;
  is_diagnostic: boolean;
  status: ContentStatus;
}

export interface ListeningQuestion {
  id: string;
  material_id: string;
  prompt: string;
  question_type: QuestionType;
  options: QuestionOption[];
  points: number;
  sort_order: number;
}

export interface WritingTask {
  id: string;
  slug: string;
  title: string;
  prompt: string;
  instructions: string | null;
  cefr_level: CefrLevel;
  task_type: 'task1' | 'task2';
  min_words: number;
  max_words: number;
  time_limit_minutes: number;
  is_diagnostic: boolean;
  status: ContentStatus;
}

export interface SpeakingPrompt {
  id: string;
  slug: string;
  title: string;
  prompt: string;
  instructions: string | null;
  part: number;
  cefr_level: CefrLevel;
  preparation_seconds: number;
  speaking_seconds: number;
  is_diagnostic: boolean;
  status: ContentStatus;
}

export interface WritingSubmission {
  id: string;
  user_id: string;
  task_id: string;
  diagnostic_attempt_id: string | null;
  content: string;
  word_count: number;
  time_spent_seconds: number;
  status: SubmissionStatus;
  revision_of: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CriterionScore {
  code: string;
  band: number;
  comment: string;
}

export interface WritingFeedback {
  id: string;
  submission_id: string;
  user_id: string;
  evaluator_id: string;
  criteria: CriterionScore[];
  overall_band: number;
  comments: string;
  decision: 'approved' | 'returned';
  created_at: string;
}

export interface SpeakingRecording {
  id: string;
  user_id: string;
  prompt_id: string;
  diagnostic_attempt_id: string | null;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  duration_seconds: number;
  status: SubmissionStatus;
  submitted_at: string;
  created_at: string;
}

export interface SpeakingFeedback {
  id: string;
  recording_id: string;
  user_id: string;
  evaluator_id: string;
  criteria: CriterionScore[];
  overall_band: number;
  comments: string;
  decision: 'approved' | 'returned';
  created_at: string;
}

export interface VocabularyWord {
  id: string;
  word: string;
  normalized: string;
  translation_uz: string;
  definition_en: string;
  example_sentence: string;
  part_of_speech: string;
  cefr_level: CefrLevel;
  phonetic: string | null;
  audio_url: string | null;
  synonyms: string[];
  antonyms: string[];
  collocations: string[];
  topic: string;
}

export interface StudentVocabulary {
  id: string;
  user_id: string;
  word_id: string;
  status: VocabState;
  repetitions: number;
  ease_factor: number;
  interval_days: number;
  next_review_at: string | null;
  last_reviewed_at: string | null;
  correct_count: number;
  incorrect_count: number;
  lapses: number;
  first_seen_at: string;
  updated_at: string;
}

export interface UploadedMaterial {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: string;
  difficulty: number;
  cefr_level: CefrLevel;
  source_url: string | null;
  material_type: MaterialType;
  input_kind: 'paste' | 'pdf' | 'docx' | 'txt' | 'audio';
  file_path: string | null;
  file_mime: string | null;
  file_size: number | null;
  extracted_text: string | null;
  transcript: string | null;
  duration_seconds: number | null;
  word_count: number;
  status: 'active' | 'flagged' | 'removed';
  created_at: string;
}

export interface MockExam {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  cefr_level: CefrLevel;
  exam_type: ExamType;
  status: ContentStatus;
  duration_minutes: number;
  max_score: number;
  published_at: string | null;
}

export interface MockSection {
  id: string;
  exam_id: string;
  skill: Skill;
  title: string;
  instructions: string | null;
  passage_text: string | null;
  audio_url: string | null;
  transcript: string | null;
  allow_transcript: boolean;
  duration_minutes: number;
  max_score: number;
  sort_order: number;
}

export interface MockQuestion {
  id: string;
  section_id: string;
  prompt: string;
  question_type: QuestionType;
  points: number;
  sort_order: number;
}

export interface MockOption {
  id: string;
  question_id: string;
  label: string;
  text: string;
  sort_order: number;
}

export interface MockAttempt {
  id: string;
  exam_id: string;
  user_id: string;
  status: AttemptStatus;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  last_saved_at: string | null;
  total_score: number;
  max_score: number;
  percentage: number | null;
}

export interface DailyPlan {
  id: string;
  user_id: string;
  plan_date: string;
  timezone: string;
  available_minutes: number;
  total_minutes: number;
  status: 'generated' | 'in_progress' | 'completed' | 'partial';
  algorithm_version: string;
  generated_at: string;
}

export interface DailyPlanTask {
  id: string;
  plan_id: string;
  user_id: string;
  activity_type: ActivityType;
  skill: Skill | null;
  title: string;
  description: string | null;
  duration_minutes: number;
  priority: number;
  sort_order: number;
  status: PlanTaskStatus;
  content_type: string | null;
  content_id: string | null;
  start_time: string | null;
  completed_at: string | null;
  actual_minutes: number | null;
}

export interface StudyStreak {
  user_id: string;
  current_streak: number;
  longest_streak: number;
  last_study_date: string | null;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: 'system' | 'evaluation' | 'schedule' | 'streak' | 'achievement';
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AssessmentRubric {
  id: string;
  skill: Skill;
  code: string;
  name_uz: string;
  name_en: string;
  description: string | null;
  max_band: number;
  weight: number;
  is_active: boolean;
}
