-- ============================================================================
-- MULTILEVEL — 0002: core tables
-- Every private row carries an owner column (user_id) so RLS is expressible
-- without joins. Shared educational content is kept in separate tables.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- IDENTITY
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  email text not null,
  avatar_url text,
  timezone text not null default 'Asia/Tashkent',
  locale text not null default 'uz' check (locale in ('uz', 'en')),
  onboarding_completed_at timestamptz,
  diagnostic_completed_at timestamptz,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_email_lower_idx on public.profiles (lower(email));
create index profiles_role_lookup_idx on public.profiles (created_at desc);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.user_role not null default 'student',
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create index user_roles_user_idx on public.user_roles (user_id);

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  personality_mode public.personality_mode not null default 'kind',
  daily_reminder_enabled boolean not null default true,
  reminder_time time not null default '19:00',
  reduced_motion boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- ONBOARDING
-- ---------------------------------------------------------------------------
create table public.student_availability (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7), -- ISO: 1 = Monday
  is_available boolean not null default true,
  minutes integer not null default 60 check (minutes between 15 and 480),
  start_time time not null default '18:00',
  created_at timestamptz not null default now(),
  unique (user_id, day_of_week)
);

create table public.student_targets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  current_level public.cefr_level,
  target_level public.cefr_level not null default 'B2',
  self_assessed_level public.cefr_level,
  exam_date date,
  weekly_goal_minutes integer not null default 300 check (weekly_goal_minutes between 0 and 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (exam_date is null or exam_date > date '2020-01-01')
);

create trigger student_targets_set_updated_at
  before update on public.student_targets
  for each row execute function public.set_updated_at();

create table public.onboarding_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- SHARED CONTENT — READING / LISTENING / WRITING / SPEAKING
-- ---------------------------------------------------------------------------
create table public.reading_passages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text,
  body text not null,
  cefr_level public.cefr_level not null default 'B2',
  topic text not null default 'general',
  word_count integer not null default 0 check (word_count >= 0),
  estimated_minutes integer not null default 5 check (estimated_minutes between 1 and 180),
  is_diagnostic boolean not null default false,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reading_passages_published_idx on public.reading_passages (status, cefr_level);
create index reading_passages_diagnostic_idx on public.reading_passages (is_diagnostic) where is_diagnostic;

create trigger reading_passages_set_updated_at
  before update on public.reading_passages
  for each row execute function public.set_updated_at();

create table public.reading_questions (
  id uuid primary key default gen_random_uuid(),
  passage_id uuid not null references public.reading_passages (id) on delete cascade,
  prompt text not null,
  question_type public.question_type not null default 'multiple_choice',
  options jsonb not null default '[]'::jsonb, -- [{ "id": "a", "text": "..." }]
  correct_option_ids text[] not null default '{}',
  explanation text,
  points numeric(5, 2) not null default 1 check (points > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index reading_questions_passage_idx on public.reading_questions (passage_id, sort_order);

create table public.listening_materials (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  audio_url text,
  transcript text,
  cefr_level public.cefr_level not null default 'B2',
  topic text not null default 'general',
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  allow_transcript boolean not null default false,
  is_diagnostic boolean not null default false,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index listening_materials_published_idx on public.listening_materials (status, cefr_level);

create trigger listening_materials_set_updated_at
  before update on public.listening_materials
  for each row execute function public.set_updated_at();

create table public.listening_questions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.listening_materials (id) on delete cascade,
  prompt text not null,
  question_type public.question_type not null default 'multiple_choice',
  options jsonb not null default '[]'::jsonb,
  correct_option_ids text[] not null default '{}',
  explanation text,
  points numeric(5, 2) not null default 1 check (points > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index listening_questions_material_idx on public.listening_questions (material_id, sort_order);

create table public.writing_tasks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  prompt text not null,
  instructions text,
  cefr_level public.cefr_level not null default 'B2',
  task_type text not null default 'task2' check (task_type in ('task1', 'task2')),
  min_words integer not null default 150 check (min_words between 20 and 1000),
  max_words integer not null default 400 check (max_words between 50 and 2000),
  time_limit_minutes integer not null default 40 check (time_limit_minutes between 5 and 180),
  is_diagnostic boolean not null default false,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_words > min_words)
);

create trigger writing_tasks_set_updated_at
  before update on public.writing_tasks
  for each row execute function public.set_updated_at();

create table public.speaking_prompts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  prompt text not null,
  instructions text,
  part smallint not null default 1 check (part between 1 and 4),
  cefr_level public.cefr_level not null default 'B2',
  preparation_seconds integer not null default 60 check (preparation_seconds between 0 and 600),
  speaking_seconds integer not null default 120 check (speaking_seconds between 30 and 600),
  is_diagnostic boolean not null default false,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger speaking_prompts_set_updated_at
  before update on public.speaking_prompts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- ASSESSMENT
-- ---------------------------------------------------------------------------
create table public.assessment_rubrics (
  id uuid primary key default gen_random_uuid(),
  skill public.skill not null,
  code text not null,
  name_uz text not null,
  name_en text not null,
  description text,
  max_band numeric(4, 2) not null default 9 check (max_band > 0),
  weight numeric(4, 3) not null default 0.25 check (weight > 0 and weight <= 1),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (skill, code)
);

create table public.diagnostic_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.assessment_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  expires_at timestamptz,
  reading_score numeric(7, 2) not null default 0,
  reading_max numeric(7, 2) not null default 0,
  listening_score numeric(7, 2) not null default 0,
  listening_max numeric(7, 2) not null default 0,
  total_score numeric(7, 2) not null default 0,
  max_score numeric(7, 2) not null default 0,
  percentage numeric(5, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index diagnostic_attempts_user_idx on public.diagnostic_attempts (user_id, started_at desc);
create unique index diagnostic_attempts_one_active_idx
  on public.diagnostic_attempts (user_id)
  where status = 'in_progress';

create trigger diagnostic_attempts_set_updated_at
  before update on public.diagnostic_attempts
  for each row execute function public.set_updated_at();

create table public.diagnostic_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.diagnostic_attempts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill public.skill not null,
  content_id uuid,
  answer_text text,
  selected_option_ids text[] not null default '{}',
  is_correct boolean,
  points numeric(6, 2) not null default 0,
  max_points numeric(6, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (attempt_id, skill, content_id)
);

create index diagnostic_answers_attempt_idx on public.diagnostic_answers (attempt_id);

create table public.skill_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill public.skill not null,
  source text not null check (source in ('diagnostic', 'mock_exam', 'practice', 'manual')),
  source_id uuid,
  raw_score numeric(7, 2) not null default 0,
  max_score numeric(7, 2) not null default 0,
  percentage numeric(5, 2),
  level public.cefr_level,
  status public.assessment_status not null default 'auto_scored',
  evaluator_id uuid references public.profiles (id) on delete set null,
  notes text,
  assessed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index skill_assessments_user_skill_idx
  on public.skill_assessments (user_id, skill, assessed_at desc);
create index skill_assessments_status_idx on public.skill_assessments (status);

create table public.assessment_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill public.skill not null,
  source text not null check (source in ('diagnostic', 'mock_exam', 'practice')),
  source_id uuid,
  raw_score numeric(7, 2) not null default 0,
  max_score numeric(7, 2) not null default 0,
  percentage numeric(5, 2),
  level public.cefr_level,
  status public.assessment_status not null default 'auto_scored',
  criteria_scores jsonb not null default '[]'::jsonb,
  evaluator_id uuid references public.profiles (id) on delete set null,
  feedback text,
  created_at timestamptz not null default now(),
  unique (user_id, source, source_id, skill)
);

create index assessment_results_user_idx on public.assessment_results (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- PLANNING
-- ---------------------------------------------------------------------------
create table public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_date date not null,
  timezone text not null default 'Asia/Tashkent',
  available_minutes integer not null check (available_minutes >= 0),
  total_minutes integer not null default 0 check (total_minutes >= 0),
  status text not null default 'generated' check (status in ('generated', 'in_progress', 'completed', 'partial')),
  algorithm_version text not null default 'v1',
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, plan_date),
  check (total_minutes <= available_minutes)
);

create index daily_plans_user_date_idx on public.daily_plans (user_id, plan_date desc);

create trigger daily_plans_set_updated_at
  before update on public.daily_plans
  for each row execute function public.set_updated_at();

create table public.daily_plan_tasks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.daily_plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  activity_type public.activity_type not null,
  skill public.skill,
  title text not null,
  description text,
  duration_minutes integer not null check (duration_minutes > 0),
  priority numeric(6, 3) not null default 0,
  sort_order integer not null default 0,
  status public.plan_task_status not null default 'pending',
  content_type text check (content_type in ('reading_passage', 'listening_material', 'writing_task', 'speaking_prompt', 'vocabulary', 'mock_exam')),
  content_id uuid,
  start_time time,
  completed_at timestamptz,
  actual_minutes integer check (actual_minutes is null or actual_minutes >= 0),
  created_at timestamptz not null default now(),
  unique (plan_id, activity_type, skill, content_id)
);

create index daily_plan_tasks_plan_idx on public.daily_plan_tasks (plan_id, sort_order);
create index daily_plan_tasks_user_status_idx on public.daily_plan_tasks (user_id, status);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  task_id uuid references public.daily_plan_tasks (id) on delete set null,
  skill public.skill,
  activity_type public.activity_type not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_minutes integer not null default 0 check (duration_minutes >= 0),
  created_at timestamptz not null default now()
);

create index study_sessions_user_date_idx on public.study_sessions (user_id, started_at desc);

create table public.study_streaks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_study_date date,
  updated_at timestamptz not null default now()
);

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code text not null,
  earned_at timestamptz not null default now(),
  unique (user_id, code)
);

-- ---------------------------------------------------------------------------
-- SUBMISSIONS
-- ---------------------------------------------------------------------------
create table public.writing_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  task_id uuid not null references public.writing_tasks (id) on delete restrict,
  diagnostic_attempt_id uuid references public.diagnostic_attempts (id) on delete set null,
  content text not null default '',
  word_count integer not null default 0 check (word_count >= 0),
  time_spent_seconds integer not null default 0 check (time_spent_seconds >= 0),
  status public.submission_status not null default 'draft',
  revision_of uuid references public.writing_submissions (id) on delete set null,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index writing_submissions_user_idx on public.writing_submissions (user_id, created_at desc);
create index writing_submissions_status_idx on public.writing_submissions (status);

create trigger writing_submissions_set_updated_at
  before update on public.writing_submissions
  for each row execute function public.set_updated_at();

create table public.writing_feedback (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references public.writing_submissions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  evaluator_id uuid not null references public.profiles (id) on delete restrict,
  criteria jsonb not null default '[]'::jsonb, -- [{ code, band, comment }]
  overall_band numeric(4, 2) not null check (overall_band >= 0),
  comments text not null default '',
  decision text not null default 'approved' check (decision in ('approved', 'returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger writing_feedback_set_updated_at
  before update on public.writing_feedback
  for each row execute function public.set_updated_at();

create table public.speaking_recordings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  prompt_id uuid not null references public.speaking_prompts (id) on delete restrict,
  diagnostic_attempt_id uuid references public.diagnostic_attempts (id) on delete set null,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  status public.submission_status not null default 'submitted',
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index speaking_recordings_user_idx on public.speaking_recordings (user_id, created_at desc);
create index speaking_recordings_status_idx on public.speaking_recordings (status);

create table public.speaking_feedback (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null unique references public.speaking_recordings (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  evaluator_id uuid not null references public.profiles (id) on delete restrict,
  criteria jsonb not null default '[]'::jsonb,
  overall_band numeric(4, 2) not null check (overall_band >= 0),
  comments text not null default '',
  decision text not null default 'approved' check (decision in ('approved', 'returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger speaking_feedback_set_updated_at
  before update on public.speaking_feedback
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- VOCABULARY
-- ---------------------------------------------------------------------------
create table public.vocabulary_words (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  normalized text not null unique,
  translation_uz text not null,
  definition_en text not null,
  example_sentence text not null,
  part_of_speech text not null default 'noun',
  cefr_level public.cefr_level not null default 'C1',
  phonetic text,
  audio_url text,
  synonyms text[] not null default '{}',
  antonyms text[] not null default '{}',
  collocations text[] not null default '{}',
  topic text not null default 'general',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (char_length(trim(normalized)) between 2 and 80)
);

create index vocabulary_words_topic_idx on public.vocabulary_words (topic);
create index vocabulary_words_level_idx on public.vocabulary_words (cefr_level);

create table public.vocabulary_sources (
  id uuid primary key default gen_random_uuid(),
  source_type public.vocab_source_type not null,
  title text not null,
  url text,
  material_id uuid,
  user_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index vocabulary_sources_user_idx on public.vocabulary_sources (user_id);

create table public.vocabulary_source_relations (
  word_id uuid not null references public.vocabulary_words (id) on delete cascade,
  source_id uuid not null references public.vocabulary_sources (id) on delete cascade,
  primary key (word_id, source_id)
);

create table public.student_vocabulary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  word_id uuid not null references public.vocabulary_words (id) on delete cascade,
  status public.vocab_state not null default 'learning',
  repetitions integer not null default 0 check (repetitions >= 0),
  ease_factor numeric(4, 2) not null default 2.5 check (ease_factor between 1.3 and 5.0),
  interval_days integer not null default 0 check (interval_days >= 0),
  next_review_at timestamptz,
  last_reviewed_at timestamptz,
  correct_count integer not null default 0 check (correct_count >= 0),
  incorrect_count integer not null default 0 check (incorrect_count >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  first_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, word_id)
);

create index student_vocabulary_user_status_idx on public.student_vocabulary (user_id, status);
create index student_vocabulary_due_idx on public.student_vocabulary (user_id, next_review_at);

create trigger student_vocabulary_set_updated_at
  before update on public.student_vocabulary
  for each row execute function public.set_updated_at();

create table public.vocabulary_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  student_vocabulary_id uuid not null references public.student_vocabulary (id) on delete cascade,
  rating public.vocab_rating not null,
  prev_interval integer not null default 0,
  next_interval integer not null default 0,
  prev_ease numeric(4, 2) not null default 2.5,
  next_ease numeric(4, 2) not null default 2.5,
  reviewed_at timestamptz not null default now()
);

create index vocabulary_reviews_user_idx on public.vocabulary_reviews (user_id, reviewed_at desc);

-- Deterministic daily assignment ledger. Guarantees a word is never handed out
-- as "new" twice and makes daily batches idempotent.
create table public.vocabulary_daily_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_date date not null,
  word_id uuid not null references public.vocabulary_words (id) on delete cascade,
  kind text not null check (kind in ('new', 'review')),
  student_vocabulary_id uuid references public.student_vocabulary (id) on delete cascade,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, assigned_date, word_id)
);

create index vocabulary_daily_assignments_user_date_idx
  on public.vocabulary_daily_assignments (user_id, assigned_date desc);

-- ---------------------------------------------------------------------------
-- UPLOADED MATERIALS
-- ---------------------------------------------------------------------------
create table public.uploaded_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  description text,
  category text not null default 'general',
  difficulty smallint not null default 3 check (difficulty between 1 and 5),
  cefr_level public.cefr_level not null default 'B2',
  source_url text,
  material_type public.material_type not null,
  input_kind public.material_input not null,
  file_path text,
  file_mime text,
  file_size bigint check (file_size is null or file_size > 0),
  extracted_text text,
  transcript text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  word_count integer not null default 0 check (word_count >= 0),
  status public.material_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index uploaded_materials_user_idx on public.uploaded_materials (user_id, created_at desc);
create index uploaded_materials_status_idx on public.uploaded_materials (status);

create trigger uploaded_materials_set_updated_at
  before update on public.uploaded_materials
  for each row execute function public.set_updated_at();

-- vocabulary_sources is defined above (vocabulary section), before
-- uploaded_materials existed, so its foreign key to materials is added here.
alter table public.vocabulary_sources
  add constraint vocabulary_sources_material_id_fkey
  foreign key (material_id) references public.uploaded_materials (id) on delete set null;

create table public.material_notes (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.uploaded_materials (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(content) <= 10000),
  created_at timestamptz not null default now()
);

create index material_notes_material_idx on public.material_notes (material_id, created_at desc);

create table public.material_highlights (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.uploaded_materials (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  selected_text text not null check (char_length(selected_text) between 1 and 500),
  note text,
  color text not null default 'gold' check (color in ('gold', 'blue', 'green')),
  start_offset integer not null default 0 check (start_offset >= 0),
  end_offset integer not null default 0 check (end_offset >= 0),
  created_at timestamptz not null default now(),
  check (end_offset >= start_offset)
);

create index material_highlights_material_idx on public.material_highlights (material_id, created_at desc);

create table public.material_completions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.uploaded_materials (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  minutes_spent integer not null default 0 check (minutes_spent >= 0),
  completed_at timestamptz not null default now(),
  unique (material_id, user_id)
);

-- ---------------------------------------------------------------------------
-- MOCK EXAMINATIONS
-- ---------------------------------------------------------------------------
create table public.mock_exams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  cefr_level public.cefr_level not null default 'B2',
  exam_type public.exam_type not null default 'full',
  status public.content_status not null default 'draft',
  duration_minutes integer not null default 90 check (duration_minutes between 5 and 300),
  max_score numeric(7, 2) not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index mock_exams_status_idx on public.mock_exams (status, created_at desc);

create trigger mock_exams_set_updated_at
  before update on public.mock_exams
  for each row execute function public.set_updated_at();

create table public.mock_sections (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.mock_exams (id) on delete cascade,
  skill public.skill not null,
  title text not null,
  instructions text,
  passage_text text,
  audio_url text,
  transcript text,
  allow_transcript boolean not null default false,
  duration_minutes integer not null default 20 check (duration_minutes between 1 and 180),
  max_score numeric(7, 2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index mock_sections_exam_idx on public.mock_sections (exam_id, sort_order);

create table public.mock_questions (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.mock_sections (id) on delete cascade,
  prompt text not null,
  question_type public.question_type not null default 'multiple_choice',
  explanation text,
  points numeric(5, 2) not null default 1 check (points > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index mock_questions_section_idx on public.mock_questions (section_id, sort_order);

create table public.mock_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.mock_questions (id) on delete cascade,
  label text not null,
  text text not null,
  is_correct boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index mock_options_question_idx on public.mock_options (question_id, sort_order);

create table public.mock_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.mock_exams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  last_saved_at timestamptz,
  total_score numeric(7, 2) not null default 0,
  max_score numeric(7, 2) not null default 0,
  percentage numeric(5, 2),
  created_at timestamptz not null default now()
);

create index mock_attempts_user_idx on public.mock_attempts (user_id, started_at desc);
create unique index mock_attempts_one_active_idx
  on public.mock_attempts (user_id, exam_id)
  where status = 'in_progress';

create table public.mock_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.mock_attempts (id) on delete cascade,
  question_id uuid not null references public.mock_questions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  selected_option_ids uuid[] not null default '{}',
  answer_text text,
  is_correct boolean,
  points_awarded numeric(5, 2) not null default 0,
  flagged boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index mock_answers_attempt_idx on public.mock_answers (attempt_id);

create table public.mock_results (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.mock_attempts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill public.skill not null,
  raw_score numeric(7, 2) not null default 0,
  max_score numeric(7, 2) not null default 0,
  percentage numeric(5, 2),
  level public.cefr_level,
  status public.assessment_status not null default 'auto_scored',
  created_at timestamptz not null default now(),
  unique (attempt_id, skill)
);

create index mock_results_user_idx on public.mock_results (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- ADMINISTRATION
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);

create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create table public.system_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.content_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_uz text not null,
  name_en text not null,
  kind text not null default 'general' check (kind in ('general', 'reading', 'listening', 'vocabulary')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  personality_mode public.personality_mode not null,
  locale text not null default 'uz' check (locale in ('uz', 'en')),
  body text not null,
  created_at timestamptz not null default now(),
  unique (key, personality_mode, locale)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null default 'system',
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
