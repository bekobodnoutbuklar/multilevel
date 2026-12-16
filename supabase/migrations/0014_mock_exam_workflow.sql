-- ============================================================================
-- MULTILEVEL — 0014: mock exam workflow hardening
-- ============================================================================
-- Mock attempts are timed, autosaved and scored exclusively through
-- SECURITY DEFINER functions. The browser never chooses the expiry, never
-- writes a score and never receives answer keys before submission:
--   * mock_attempts / mock_answers / mock_results become read-only for
--     authenticated users (owner-scoped SELECT policies from 0004 stay);
--   * start_mock_attempt() creates or resumes the single active attempt and
--     sets the expiry on the server;
--   * save_mock_answer() autosaves one answer while the attempt is live and
--     validates that the question/options belong to the attempt's exam;
--   * submit_mock_attempt() stores the final batch (inside the grace window),
--     scores reading/listening objective questions in SQL, and records the
--     writing/speaking sections as awaiting a human evaluator;
--   * get_mock_review() returns the answer key + explanations only after the
--     attempt has been submitted/expired.

revoke all on public.mock_attempts from anon, authenticated;
revoke all on public.mock_answers from anon, authenticated;
revoke all on public.mock_results from anon, authenticated;

grant select on public.mock_attempts to authenticated;
grant select on public.mock_answers to authenticated;
grant select on public.mock_results to authenticated;

drop policy if exists "mock_attempts_insert_own" on public.mock_attempts;
drop policy if exists "mock_attempts_update_own" on public.mock_attempts;
drop policy if exists "mock_answers_insert_own" on public.mock_answers;
drop policy if exists "mock_answers_update_own" on public.mock_answers;

-- Explicitly keep the question bank read-only for authenticated users; admin
-- content writes use the service role (or the admin policy + full grants in
-- the dashboard). This is defence in depth against default table privileges.
revoke insert, update, delete on public.mock_options from anon, authenticated;

create index if not exists mock_answers_user_question_idx
  on public.mock_answers (user_id, question_id);

-- ---------------------------------------------------------------------------
-- Internal finalizer. Not callable by API roles directly (execute revoked).
-- Scores the attempt from authoritative rows, writes per-skill results and the
-- mirroring skill_assessments rows, updates attempt totals and notifies the
-- student. Idempotent for attempts that already left 'in_progress'.
-- ---------------------------------------------------------------------------
create or replace function public.finalize_mock_attempt_internal(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.mock_attempts%rowtype;
  v_exam public.mock_exams%rowtype;
  v_question record;
  v_answer public.mock_answers%rowtype;
  v_has_answer boolean;
  v_selected uuid[];
  v_correct_ids uuid[];
  v_is_correct boolean;
  v_points numeric;
  v_skill record;
  v_max numeric;
  v_raw numeric;
  v_pct numeric;
  v_status public.assessment_status;
  v_has_manual boolean := false;
  v_total numeric := 0;
  v_total_max numeric := 0;
  v_percentage numeric;
  v_attempt_status public.attempt_status;
begin
  select * into v_attempt
    from public.mock_attempts
   where id = p_attempt_id
   for update;

  if not found then
    raise exception 'Attempt not found' using errcode = 'P0002';
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'submitted_at', v_attempt.submitted_at,
      'total_score', v_attempt.total_score,
      'max_score', v_attempt.max_score,
      'percentage', v_attempt.percentage,
      'has_manual', exists (
        select 1 from public.mock_results r
         where r.attempt_id = v_attempt.id and r.status = 'awaiting_review'
      )
    );
  end if;

  select * into v_exam from public.mock_exams where id = v_attempt.exam_id;

  -- 1. Score every question that has an answer row. Objective reading/listening
  --    questions are compared against the hidden option key; open responses in
  --    writing/speaking sections stay pending human review (is_correct = null).
  for v_question in
    select q.id as question_id,
           q.question_type,
           q.points,
           s.skill
      from public.mock_questions q
      join public.mock_sections s on s.id = q.section_id
     where s.exam_id = v_attempt.exam_id
  loop
    select * into v_answer
      from public.mock_answers
     where attempt_id = v_attempt.id
       and question_id = v_question.question_id;
    v_has_answer := found;

    if not v_has_answer then
      continue;
    end if;

    if v_question.skill in ('reading', 'listening')
       and v_question.question_type in ('multiple_choice', 'true_false_not_given', 'matching') then
      select coalesce(array_agg(o.id order by o.id), '{}'::uuid[])
        into v_correct_ids
        from public.mock_options o
       where o.question_id = v_question.question_id
         and o.is_correct;

      v_selected := coalesce(v_answer.selected_option_ids, '{}'::uuid[]);
      if cardinality(v_selected) = 0 then
        v_is_correct := null;
        v_points := 0;
      else
        v_is_correct := v_selected @> v_correct_ids
          and v_selected <@ v_correct_ids
          and cardinality(v_correct_ids) > 0;
        v_points := case when v_is_correct then v_question.points else 0 end;
      end if;
    elsif v_question.skill in ('reading', 'listening')
       and v_question.question_type in ('gap_fill', 'short_answer') then
      -- Text answers for reading/listening are compared against accepted
      -- answers stored as option labels/texts marked is_correct.
      if nullif(btrim(coalesce(v_answer.answer_text, '')), '') is null then
        v_is_correct := null;
        v_points := 0;
      else
        v_is_correct := exists (
          select 1
            from public.mock_options o
           where o.question_id = v_question.question_id
             and o.is_correct
             and lower(btrim(o.text)) = lower(btrim(v_answer.answer_text))
        );
        v_points := case when v_is_correct then v_question.points else 0 end;
      end if;
    else
      v_is_correct := null;
      v_points := 0;
    end if;

    update public.mock_answers
       set is_correct = v_is_correct,
           points_awarded = v_points
     where id = v_answer.id;
  end loop;

  -- 2. Aggregate per skill into mock_results + skill_assessments.
  delete from public.skill_assessments
   where user_id = v_attempt.user_id
     and source = 'mock_exam'
     and source_id = v_attempt.id;

  for v_skill in
    select distinct s.skill
      from public.mock_sections s
     where s.exam_id = v_attempt.exam_id
     order by s.skill
  loop
    select coalesce(sum(q.points), 0)
      into v_max
      from public.mock_questions q
      join public.mock_sections s on s.id = q.section_id
     where s.exam_id = v_attempt.exam_id
       and s.skill = v_skill.skill;

    if v_max <= 0 then
      continue;
    end if;

    if v_skill.skill in ('writing', 'speaking') then
      v_raw := 0;
      v_pct := null;
      v_status := 'awaiting_review';
      v_has_manual := true;
    else
      select coalesce(sum(a.points_awarded), 0)
        into v_raw
        from public.mock_answers a
        join public.mock_questions q on q.id = a.question_id
        join public.mock_sections s on s.id = q.section_id
       where a.attempt_id = v_attempt.id
         and s.exam_id = v_attempt.exam_id
         and s.skill = v_skill.skill;
      v_pct := case when v_max > 0 then round(v_raw / v_max * 100, 2) else null end;
      v_status := 'auto_scored';
      v_total := v_total + v_raw;
      v_total_max := v_total_max + v_max;
    end if;

    insert into public.mock_results
      (attempt_id, user_id, skill, raw_score, max_score, percentage, level, status)
    values
      (v_attempt.id, v_attempt.user_id, v_skill.skill, v_raw, v_max, v_pct,
       case when v_status = 'auto_scored' then public.level_from_percentage(v_pct) else null end,
       v_status)
    on conflict (attempt_id, skill) do update
      set raw_score = excluded.raw_score,
          max_score = excluded.max_score,
          percentage = excluded.percentage,
          level = excluded.level,
          status = excluded.status;

    insert into public.skill_assessments
      (user_id, skill, source, source_id, raw_score, max_score, percentage, level, status, notes)
    values
      (v_attempt.user_id, v_skill.skill, 'mock_exam', v_attempt.id, v_raw, v_max, v_pct,
       case when v_status = 'auto_scored' then public.level_from_percentage(v_pct) else null end,
       v_status,
       case when v_status = 'awaiting_review'
            then 'Inson (administrator) tomonidan baholanadi.'
            else 'Sinov imtihoni natijasi.' end);
  end loop;

  v_percentage := case
    when v_total_max > 0 then round(v_total / v_total_max * 100, 2)
    else null
  end;
  v_attempt_status := case
    when v_has_manual then 'submitted'::public.attempt_status
    else 'graded'::public.attempt_status
  end;

  update public.mock_attempts
     set status = v_attempt_status,
         submitted_at = coalesce(submitted_at, now()),
         last_saved_at = now(),
         total_score = v_total,
         max_score = v_total_max,
         percentage = v_percentage
   where id = v_attempt.id;

  insert into public.notifications (user_id, type, title, body, link)
  values (
    v_attempt.user_id,
    'system',
    'Sinov imtihoni yakunlandi',
    '«' || coalesce(v_exam.title, 'Sinov imtihoni') || '» yakunlandi. Natijani ko‘rish uchun bosing.',
    '/mock-exams/attempts/' || v_attempt.id::text || '/result'
  );

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt_status,
    'submitted_at', now(),
    'total_score', v_total,
    'max_score', v_total_max,
    'percentage', v_percentage,
    'has_manual', v_has_manual
  );
end;
$$;

revoke all on function public.finalize_mock_attempt_internal(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Start (or resume) the single active attempt for an exam. The expiry is set
-- on the server from the exam's duration; an expired in-progress attempt is
-- finalized first so it can never block a fresh sitting.
-- ---------------------------------------------------------------------------
create or replace function public.start_mock_attempt(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_exam public.mock_exams%rowtype;
  v_existing public.mock_attempts%rowtype;
  v_id uuid;
  v_max numeric := 0;
  v_row public.mock_attempts%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into v_exam
    from public.mock_exams
   where id = p_exam_id and status = 'published';
  if not found then
    raise exception 'Exam is not available' using errcode = '42501';
  end if;

  select * into v_existing
    from public.mock_attempts
   where user_id = v_user
     and exam_id = p_exam_id
     and status = 'in_progress'
   order by started_at desc
   limit 1
   for update;

  if found then
    if v_existing.expires_at > now() then
      return jsonb_build_object(
        'attempt_id', v_existing.id,
        'resumed', true,
        'expires_at', v_existing.expires_at,
        'server_now', now()
      );
    end if;
    perform public.finalize_mock_attempt_internal(v_existing.id);
  end if;

  select coalesce(sum(q.points), 0)
    into v_max
    from public.mock_questions q
    join public.mock_sections s on s.id = q.section_id
   where s.exam_id = p_exam_id;

  insert into public.mock_attempts (exam_id, user_id, expires_at, max_score)
  values (
    p_exam_id,
    v_user,
    now() + make_interval(mins => greatest(v_exam.duration_minutes, 5)),
    v_max
  )
  returning * into v_row;

  return jsonb_build_object(
    'attempt_id', v_row.id,
    'resumed', false,
    'expires_at', v_row.expires_at,
    'server_now', now()
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Autosave one answer while the attempt is live.
-- ---------------------------------------------------------------------------
create or replace function public.save_mock_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_option_ids uuid[] default '{}'::uuid[],
  p_answer_text text default null,
  p_flagged boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.mock_attempts%rowtype;
  v_selected uuid[];
  v_text text;
  v_now timestamptz := now();
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into v_attempt
    from public.mock_attempts
   where id = p_attempt_id and user_id = v_user;
  if not found then
    raise exception 'Attempt not found' using errcode = 'P0002';
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'Attempt is not in progress' using errcode = '22023';
  end if;

  if v_attempt.expires_at + interval '30 seconds' < v_now then
    -- Raising rolls the statement back; the attempt is finalized lazily by
    -- submit_mock_attempt(), get_mock_review() or the next start_mock_attempt().
    raise exception 'Attempt expired' using errcode = '22007';
  end if;

  if not exists (
    select 1
      from public.mock_questions q
      join public.mock_sections s on s.id = q.section_id
     where q.id = p_question_id
       and s.exam_id = v_attempt.exam_id
  ) then
    raise exception 'Question does not belong to this exam' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct o.id), '{}'::uuid[])
    into v_selected
    from public.mock_options o
   where o.question_id = p_question_id
     and o.id = any(coalesce(p_selected_option_ids, '{}'::uuid[]));

  v_text := nullif(left(btrim(coalesce(p_answer_text, '')), 20000), '');

  insert into public.mock_answers
    (attempt_id, question_id, user_id, selected_option_ids, answer_text, flagged, updated_at)
  values
    (v_attempt.id, p_question_id, v_user, coalesce(v_selected, '{}'::uuid[]), v_text,
     coalesce(p_flagged, false), v_now)
  on conflict (attempt_id, question_id) do update
    set selected_option_ids = excluded.selected_option_ids,
        answer_text = excluded.answer_text,
        flagged = excluded.flagged,
        updated_at = v_now;

  update public.mock_attempts
     set last_saved_at = v_now
   where id = v_attempt.id;

  return jsonb_build_object(
    'saved_at', v_now,
    'server_now', v_now,
    'remaining_seconds', greatest(0, floor(extract(epoch from (v_attempt.expires_at - v_now)))::integer)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Submit the attempt. Final batch answers are accepted only inside a short
-- server-side grace window; otherwise already-saved answers are scored. The
-- function is idempotent and returns the stored summary for finished attempts.
-- ---------------------------------------------------------------------------
create or replace function public.submit_mock_attempt(
  p_attempt_id uuid,
  p_answers jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.mock_attempts%rowtype;
  v_item jsonb;
  v_question_id uuid;
  v_selected uuid[];
  v_text text;
  v_flagged boolean;
  v_within_grace boolean;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into v_attempt
    from public.mock_attempts
   where id = p_attempt_id and user_id = v_user
   for update;

  if not found then
    raise exception 'Attempt not found' using errcode = 'P0002';
  end if;

  if v_attempt.status <> 'in_progress' then
    return public.finalize_mock_attempt_internal(v_attempt.id);
  end if;

  v_within_grace := now() <= v_attempt.expires_at + interval '30 seconds';

  if v_within_grace and p_answers is not null and jsonb_typeof(p_answers) = 'array' then
    for v_item in select * from jsonb_array_elements(p_answers)
    loop
      begin
        v_question_id := (v_item ->> 'question_id')::uuid;
      exception when others then
        continue;
      end;

      if not exists (
        select 1
          from public.mock_questions q
          join public.mock_sections s on s.id = q.section_id
         where q.id = v_question_id
           and s.exam_id = v_attempt.exam_id
      ) then
        continue;
      end if;

      begin
        v_selected := coalesce(
          array(
            select jsonb_array_elements_text(coalesce(v_item -> 'selected_option_ids', '[]'::jsonb))
          ),
          '{}'::text[]
        )::uuid[];
      exception when others then
        v_selected := '{}'::uuid[];
      end;

      select coalesce(array_agg(distinct o.id), '{}'::uuid[])
        into v_selected
        from public.mock_options o
       where o.question_id = v_question_id
         and o.id = any(coalesce(v_selected, '{}'::uuid[]));

      v_text := nullif(left(btrim(coalesce(v_item ->> 'answer_text', '')), 20000), '');
      v_flagged := coalesce((v_item ->> 'flagged')::boolean, false);

      insert into public.mock_answers
        (attempt_id, question_id, user_id, selected_option_ids, answer_text, flagged, updated_at)
      values
        (v_attempt.id, v_question_id, v_user, coalesce(v_selected, '{}'::uuid[]), v_text,
         v_flagged, now())
      on conflict (attempt_id, question_id) do update
        set selected_option_ids = excluded.selected_option_ids,
            answer_text = excluded.answer_text,
            flagged = excluded.flagged,
            updated_at = now();
    end loop;
  end if;

  return public.finalize_mock_attempt_internal(v_attempt.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Post-submission review: returns the answer key, explanations, the student's
-- answers and per-skill results. Only the attempt owner can call it, and only
-- after the attempt has been submitted or expired.
-- ---------------------------------------------------------------------------
create or replace function public.get_mock_review(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.mock_attempts%rowtype;
  v_results jsonb;
  v_sections jsonb;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into v_attempt
    from public.mock_attempts
   where id = p_attempt_id and user_id = v_user;
  if not found then
    raise exception 'Attempt not found' using errcode = 'P0002';
  end if;

  if v_attempt.status = 'in_progress' then
    if v_attempt.expires_at + interval '30 seconds' < now() then
      perform public.finalize_mock_attempt_internal(p_attempt_id);
      select * into v_attempt from public.mock_attempts where id = p_attempt_id;
    else
      raise exception 'Attempt has not been submitted' using errcode = '22023';
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'skill', r.skill,
           'raw_score', r.raw_score,
           'max_score', r.max_score,
           'percentage', r.percentage,
           'level', r.level,
           'status', r.status
         ) order by r.skill), '[]'::jsonb)
    into v_results
    from public.mock_results r
   where r.attempt_id = v_attempt.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'skill', s.skill,
           'title', s.title,
           'instructions', s.instructions,
           'passage_text', s.passage_text,
           'transcript', s.transcript,
           'allow_transcript', s.allow_transcript,
           'duration_minutes', s.duration_minutes,
           'max_score', s.max_score,
           'sort_order', s.sort_order,
           'questions', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', q.id,
                      'prompt', q.prompt,
                      'question_type', q.question_type,
                      'points', q.points,
                      'explanation', q.explanation,
                      'sort_order', q.sort_order,
                      'options', coalesce((
                        select jsonb_agg(jsonb_build_object(
                                 'id', o.id,
                                 'label', o.label,
                                 'text', o.text,
                                 'is_correct', o.is_correct,
                                 'sort_order', o.sort_order
                               ) order by o.sort_order, o.label)
                          from public.mock_options o
                         where o.question_id = q.id
                      ), '[]'::jsonb),
                      'selected_option_ids', coalesce(a.selected_option_ids, '{}'::uuid[]),
                      'answer_text', a.answer_text,
                      'flagged', coalesce(a.flagged, false),
                      'is_correct', a.is_correct,
                      'points_awarded', coalesce(a.points_awarded, 0)
                    ) order by q.sort_order, q.created_at)
               from public.mock_questions q
               left join public.mock_answers a
                 on a.question_id = q.id and a.attempt_id = v_attempt.id
              where q.section_id = s.id
           ), '[]'::jsonb)
         ) order by s.sort_order, s.created_at), '[]'::jsonb)
    into v_sections
    from public.mock_sections s
   where s.exam_id = v_attempt.exam_id;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_id', v_attempt.exam_id,
    'status', v_attempt.status,
    'submitted_at', v_attempt.submitted_at,
    'total_score', v_attempt.total_score,
    'max_score', v_attempt.max_score,
    'percentage', v_attempt.percentage,
    'results', v_results,
    'sections', v_sections
  );
end;
$$;

revoke all on function public.start_mock_attempt(uuid) from public, anon;
revoke all on function public.save_mock_answer(uuid, uuid, uuid[], text, boolean) from public, anon;
revoke all on function public.submit_mock_attempt(uuid, jsonb) from public, anon;
revoke all on function public.get_mock_review(uuid) from public, anon;

grant execute on function public.start_mock_attempt(uuid) to authenticated;
grant execute on function public.save_mock_answer(uuid, uuid, uuid[], text, boolean) to authenticated;
grant execute on function public.submit_mock_attempt(uuid, jsonb) to authenticated;
grant execute on function public.get_mock_review(uuid) to authenticated;
