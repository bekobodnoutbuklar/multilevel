-- ============================================================================
-- MULTILEVEL — 0004: Row Level Security
-- Principle: deny by default. Students only ever see their own private rows.
-- Shared content is readable when published. Admin access is granted through
-- public.is_admin() which reads user_roles server-side.
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.student_availability enable row level security;
alter table public.student_targets enable row level security;
alter table public.onboarding_responses enable row level security;
alter table public.reading_passages enable row level security;
alter table public.reading_questions enable row level security;
alter table public.listening_materials enable row level security;
alter table public.listening_questions enable row level security;
alter table public.writing_tasks enable row level security;
alter table public.speaking_prompts enable row level security;
alter table public.assessment_rubrics enable row level security;
alter table public.diagnostic_attempts enable row level security;
alter table public.diagnostic_answers enable row level security;
alter table public.skill_assessments enable row level security;
alter table public.assessment_results enable row level security;
alter table public.daily_plans enable row level security;
alter table public.daily_plan_tasks enable row level security;
alter table public.study_sessions enable row level security;
alter table public.study_streaks enable row level security;
alter table public.achievements enable row level security;
alter table public.writing_submissions enable row level security;
alter table public.writing_feedback enable row level security;
alter table public.speaking_recordings enable row level security;
alter table public.speaking_feedback enable row level security;
alter table public.vocabulary_words enable row level security;
alter table public.vocabulary_sources enable row level security;
alter table public.vocabulary_source_relations enable row level security;
alter table public.student_vocabulary enable row level security;
alter table public.vocabulary_reviews enable row level security;
alter table public.vocabulary_daily_assignments enable row level security;
alter table public.uploaded_materials enable row level security;
alter table public.material_notes enable row level security;
alter table public.material_highlights enable row level security;
alter table public.material_completions enable row level security;
alter table public.mock_exams enable row level security;
alter table public.mock_sections enable row level security;
alter table public.mock_questions enable row level security;
alter table public.mock_options enable row level security;
alter table public.mock_attempts enable row level security;
alter table public.mock_answers enable row level security;
alter table public.mock_results enable row level security;
alter table public.audit_logs enable row level security;
alter table public.system_settings enable row level security;
alter table public.content_categories enable row level security;
alter table public.message_templates enable row level security;
alter table public.notifications enable row level security;

-- ---------------------------------------------------------------------------
-- IDENTITY
-- ---------------------------------------------------------------------------
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Students may only edit display fields, never their email mirror or flags.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url, timezone, locale) on public.profiles to authenticated;

create policy "user_roles_select_own" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- No INSERT/UPDATE/DELETE policies for authenticated: role assignment is
-- performed only by the service role.

create policy "user_preferences_select_own" on public.user_preferences
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "user_preferences_update_own" on public.user_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- ONBOARDING (student-owned)
-- ---------------------------------------------------------------------------
create policy "availability_all_own" on public.student_availability
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());

create policy "targets_all_own" on public.student_targets
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());

create policy "onboarding_all_own" on public.onboarding_responses
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());

-- ---------------------------------------------------------------------------
-- SHARED CONTENT (published = readable, admin = writable)
-- ---------------------------------------------------------------------------
create policy "reading_passages_read" on public.reading_passages
  for select to authenticated
  using (status = 'published' or public.is_admin());

create policy "reading_passages_admin_write" on public.reading_passages
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "reading_questions_read" on public.reading_questions
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.reading_passages p
      where p.id = passage_id and p.status = 'published'
    )
  );

create policy "reading_questions_admin_write" on public.reading_questions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "listening_materials_read" on public.listening_materials
  for select to authenticated
  using (status = 'published' or public.is_admin());

create policy "listening_materials_admin_write" on public.listening_materials
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "listening_questions_read" on public.listening_questions
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.listening_materials m
      where m.id = material_id and m.status = 'published'
    )
  );

create policy "listening_questions_admin_write" on public.listening_questions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "writing_tasks_read" on public.writing_tasks
  for select to authenticated
  using (status = 'published' or public.is_admin());

create policy "writing_tasks_admin_write" on public.writing_tasks
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "speaking_prompts_read" on public.speaking_prompts
  for select to authenticated
  using (status = 'published' or public.is_admin());

create policy "speaking_prompts_admin_write" on public.speaking_prompts
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "assessment_rubrics_read" on public.assessment_rubrics
  for select to authenticated
  using (is_active or public.is_admin());

create policy "assessment_rubrics_admin_write" on public.assessment_rubrics
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Answer keys must never reach the browser before submission.
revoke select on public.reading_questions from anon, authenticated;
grant select (id, passage_id, prompt, question_type, options, points, sort_order, created_at)
  on public.reading_questions to authenticated;

revoke select on public.listening_questions from anon, authenticated;
grant select (id, material_id, prompt, question_type, options, points, sort_order, created_at)
  on public.listening_questions to authenticated;

revoke select on public.mock_options from anon, authenticated;
grant select (id, question_id, label, text, sort_order) on public.mock_options to authenticated;

revoke select on public.mock_questions from anon, authenticated;
grant select (id, section_id, prompt, question_type, points, sort_order, created_at)
  on public.mock_questions to authenticated;

-- ---------------------------------------------------------------------------
-- ASSESSMENT
-- ---------------------------------------------------------------------------
create policy "diagnostic_attempts_select_own" on public.diagnostic_attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "diagnostic_attempts_insert_own" on public.diagnostic_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "diagnostic_attempts_update_own" on public.diagnostic_attempts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "diagnostic_answers_select_own" on public.diagnostic_answers
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "diagnostic_answers_insert_own" on public.diagnostic_answers
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "diagnostic_answers_update_own" on public.diagnostic_answers
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "skill_assessments_select_own" on public.skill_assessments
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "assessment_results_select_own" on public.assessment_results
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- ---------------------------------------------------------------------------
-- PLANNING
-- ---------------------------------------------------------------------------
create policy "daily_plans_select_own" on public.daily_plans
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "daily_plans_insert_own" on public.daily_plans
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "daily_plans_update_own" on public.daily_plans
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "daily_plan_tasks_select_own" on public.daily_plan_tasks
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "daily_plan_tasks_insert_own" on public.daily_plan_tasks
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "daily_plan_tasks_update_own" on public.daily_plan_tasks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "study_sessions_all_own" on public.study_sessions
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()));

create policy "study_streaks_select_own" on public.study_streaks
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "achievements_select_own" on public.achievements
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- ---------------------------------------------------------------------------
-- SUBMISSIONS
-- ---------------------------------------------------------------------------
create policy "writing_submissions_select_own" on public.writing_submissions
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "writing_submissions_insert_own" on public.writing_submissions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "writing_submissions_update_own" on public.writing_submissions
  for update to authenticated
  using (user_id = (select auth.uid()) and status in ('draft', 'returned'))
  with check (user_id = (select auth.uid()));

create policy "writing_feedback_select_own" on public.writing_feedback
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "speaking_recordings_select_own" on public.speaking_recordings
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "speaking_recordings_insert_own" on public.speaking_recordings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "speaking_feedback_select_own" on public.speaking_feedback
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- ---------------------------------------------------------------------------
-- VOCABULARY
-- ---------------------------------------------------------------------------
create policy "vocabulary_words_read" on public.vocabulary_words
  for select to authenticated
  using (true);

create policy "vocabulary_words_admin_write" on public.vocabulary_words
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "vocabulary_sources_select" on public.vocabulary_sources
  for select to authenticated
  using (user_id is null or user_id = (select auth.uid()) or public.is_admin());

create policy "vocabulary_sources_insert_own" on public.vocabulary_sources
  for insert to authenticated
  with check (user_id = (select auth.uid()) or public.is_admin());

create policy "vocabulary_sources_delete_own" on public.vocabulary_sources
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "vocabulary_source_relations_select" on public.vocabulary_source_relations
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.vocabulary_sources s
      where s.id = source_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
  );

create policy "vocabulary_source_relations_write" on public.vocabulary_source_relations
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "student_vocabulary_all_own" on public.student_vocabulary
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()));

create policy "vocabulary_reviews_select_own" on public.vocabulary_reviews
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "vocabulary_reviews_insert_own" on public.vocabulary_reviews
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "vocabulary_assignments_all_own" on public.vocabulary_daily_assignments
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- UPLOADED MATERIALS
-- ---------------------------------------------------------------------------
create policy "materials_select_own" on public.uploaded_materials
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "materials_insert_own" on public.uploaded_materials
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "materials_update_own" on public.uploaded_materials
  for update to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());

create policy "materials_delete_own" on public.uploaded_materials
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "material_notes_all_own" on public.material_notes
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()));

create policy "material_highlights_all_own" on public.material_highlights
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()));

create policy "material_completions_all_own" on public.material_completions
  for all to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- MOCK EXAMINATIONS
-- ---------------------------------------------------------------------------
create policy "mock_exams_read" on public.mock_exams
  for select to authenticated
  using (status = 'published' or public.is_admin());

create policy "mock_exams_admin_write" on public.mock_exams
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "mock_sections_read" on public.mock_sections
  for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.mock_exams e where e.id = exam_id and e.status = 'published')
  );

create policy "mock_sections_admin_write" on public.mock_sections
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "mock_questions_read" on public.mock_questions
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.mock_sections s
      join public.mock_exams e on e.id = s.exam_id
      where s.id = section_id and e.status = 'published'
    )
  );

create policy "mock_questions_admin_write" on public.mock_questions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "mock_options_read" on public.mock_options
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.mock_questions q
      join public.mock_sections s on s.id = q.section_id
      join public.mock_exams e on e.id = s.exam_id
      where q.id = question_id and e.status = 'published'
    )
  );

create policy "mock_options_admin_write" on public.mock_options
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "mock_attempts_select_own" on public.mock_attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "mock_attempts_insert_own" on public.mock_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "mock_attempts_update_own" on public.mock_attempts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "mock_answers_select_own" on public.mock_answers
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "mock_answers_insert_own" on public.mock_answers
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.mock_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid()) and a.status = 'in_progress'
    )
  );

create policy "mock_answers_update_own" on public.mock_answers
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "mock_results_select_own" on public.mock_results
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- ---------------------------------------------------------------------------
-- ADMINISTRATION
-- ---------------------------------------------------------------------------
create policy "audit_logs_admin_read" on public.audit_logs
  for select to authenticated
  using (public.is_admin());

create policy "system_settings_admin" on public.system_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "content_categories_read" on public.content_categories
  for select to authenticated
  using (true);

create policy "content_categories_admin_write" on public.content_categories
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "message_templates_read" on public.message_templates
  for select to authenticated
  using (true);

create policy "message_templates_admin_write" on public.message_templates
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "notifications_select_own" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
