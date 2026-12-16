-- ============================================================================
-- MULTILEVEL — 0009: onboarding + diagnostic workflow functions
--
-- These functions exist because the browser is never allowed to write the
-- profile completion flags, score answers or read answer keys directly.
-- All three operations run as SECURITY DEFINER functions that verify the
-- caller through auth.uid().
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Marks onboarding complete only when the minimum study data exists.
-- ---------------------------------------------------------------------------
create or replace function public.complete_onboarding()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_days integer;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select count(*) into v_days
    from public.student_availability
   where user_id = v_user
     and is_available
     and minutes >= 15;

  if v_days = 0 then
    raise exception 'At least one available study day is required'
      using errcode = '23514';
  end if;

  if not exists (select 1 from public.student_targets where user_id = v_user) then
    raise exception 'Study target must be saved before completing onboarding'
      using errcode = '23514';
  end if;

  update public.profiles
     set onboarding_completed_at = coalesce(onboarding_completed_at, now())
   where id = v_user;

  insert into public.onboarding_responses (user_id, answers, completed_at)
  values (v_user, '{}'::jsonb, now())
  on conflict (user_id) do update
    set completed_at = coalesce(public.onboarding_responses.completed_at, now());
end;
$$;

revoke all on function public.complete_onboarding() from public, anon;
grant execute on function public.complete_onboarding() to authenticated;

-- ---------------------------------------------------------------------------
-- Starts (or resumes) the single active diagnostic attempt.
-- The expiry is chosen on the server from system_settings, never by the client.
-- ---------------------------------------------------------------------------
create or replace function public.start_diagnostic_attempt()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_existing public.diagnostic_attempts;
  v_minutes integer;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select * into v_existing
    from public.diagnostic_attempts
   where user_id = v_user
     and status = 'in_progress'
   order by started_at desc
   limit 1;

  if found then
    if v_existing.expires_at is not null and v_existing.expires_at <= now() then
      update public.diagnostic_attempts set status = 'expired' where id = v_existing.id;
    else
      return v_existing.id;
    end if;
  end if;

  if exists (
    select 1 from public.profiles
     where id = v_user and diagnostic_completed_at is not null
  ) then
    raise exception 'Diagnostic already completed' using errcode = '23505';
  end if;

  v_minutes := coalesce(
    (select (value ->> 'totalMinutes')::integer
       from public.system_settings
      where key = 'diagnostic_limits'),
    70
  );

  insert into public.diagnostic_attempts (user_id, expires_at)
  values (v_user, now() + make_interval(mins => greatest(v_minutes, 5)))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.start_diagnostic_attempt() from public, anon;
grant execute on function public.start_diagnostic_attempt() to authenticated;

-- ---------------------------------------------------------------------------
-- Scores reading/listening from the hidden answer keys, records the pending
-- human assessments for writing/speaking, and releases the student.
-- ---------------------------------------------------------------------------
create or replace function public.finalize_diagnostic(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.diagnostic_attempts;
  v_reading_score numeric := 0;
  v_reading_max numeric := 0;
  v_listening_score numeric := 0;
  v_listening_max numeric := 0;
  v_total numeric := 0;
  v_max numeric := 0;
  v_percentage numeric;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select * into v_attempt
    from public.diagnostic_attempts
   where id = p_attempt_id and user_id = v_user
   for update;

  if not found then
    raise exception 'Diagnostic attempt not found' using errcode = '42501';
  end if;

  if v_attempt.status in ('submitted', 'auto_scored', 'awaiting_review', 'reviewed') then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'percentage', v_attempt.percentage
    );
  end if;

  if v_attempt.expires_at is not null
     and v_attempt.expires_at + interval '45 seconds' < now() then
    update public.diagnostic_attempts set status = 'expired' where id = v_attempt.id;
    raise exception 'Diagnostic time limit exceeded' using errcode = '22007';
  end if;

  -- Reading ---------------------------------------------------------------
  update public.diagnostic_answers a
     set is_correct = case
           when q.question_type = 'gap_fill' then
             lower(btrim(coalesce(a.answer_text, ''))) in (
               select lower(btrim(value)) from unnest(q.correct_option_ids) as value
             )
           else
             a.selected_option_ids @> q.correct_option_ids
             and a.selected_option_ids <@ q.correct_option_ids
         end
    from public.reading_questions q
   where a.attempt_id = v_attempt.id
     and a.skill = 'reading'
     and q.id = a.content_id;

  update public.diagnostic_answers a
     set points = case when a.is_correct then q.points else 0 end,
         max_points = q.points
    from public.reading_questions q
   where a.attempt_id = v_attempt.id
     and a.skill = 'reading'
     and q.id = a.content_id;

  select coalesce(sum(case when a.is_correct then q.points else 0 end), 0),
         coalesce(sum(q.points), 0)
    into v_reading_score, v_reading_max
    from public.diagnostic_answers a
    join public.reading_questions q on q.id = a.content_id
    join public.reading_passages p on p.id = q.passage_id and p.is_diagnostic
   where a.attempt_id = v_attempt.id and a.skill = 'reading';

  -- Listening -------------------------------------------------------------
  update public.diagnostic_answers a
     set is_correct = case
           when q.question_type = 'gap_fill' then
             lower(btrim(coalesce(a.answer_text, ''))) in (
               select lower(btrim(value)) from unnest(q.correct_option_ids) as value
             )
           else
             a.selected_option_ids @> q.correct_option_ids
             and a.selected_option_ids <@ q.correct_option_ids
         end
    from public.listening_questions q
   where a.attempt_id = v_attempt.id
     and a.skill = 'listening'
     and q.id = a.content_id;

  update public.diagnostic_answers a
     set points = case when a.is_correct then q.points else 0 end,
         max_points = q.points
    from public.listening_questions q
   where a.attempt_id = v_attempt.id
     and a.skill = 'listening'
     and q.id = a.content_id;

  select coalesce(sum(case when a.is_correct then q.points else 0 end), 0),
         coalesce(sum(q.points), 0)
    into v_listening_score, v_listening_max
    from public.diagnostic_answers a
    join public.listening_questions q on q.id = a.content_id
    join public.listening_materials m on m.id = q.material_id and m.is_diagnostic
   where a.attempt_id = v_attempt.id and a.skill = 'listening';

  v_total := v_reading_score + v_listening_score;
  v_max := v_reading_max + v_listening_max;
  v_percentage := case when v_max > 0 then round(v_total / v_max * 100, 2) else null end;

  update public.diagnostic_attempts
     set status = 'awaiting_review',
         submitted_at = now(),
         reading_score = v_reading_score,
         reading_max = v_reading_max,
         listening_score = v_listening_score,
         listening_max = v_listening_max,
         total_score = v_total,
         max_score = v_max,
         percentage = v_percentage
   where id = v_attempt.id;

  -- Fresh assessment rows for this attempt (idempotent re-run safe).
  delete from public.skill_assessments
   where user_id = v_user
     and source = 'diagnostic'
     and source_id = v_attempt.id;

  insert into public.skill_assessments
    (user_id, skill, source, source_id, raw_score, max_score, percentage, level, status, assessed_at)
  values
    (v_user, 'reading', 'diagnostic', v_attempt.id, v_reading_score, v_reading_max,
     case when v_reading_max > 0 then round(v_reading_score / v_reading_max * 100, 2) else null end,
     public.level_from_percentage(
       case when v_reading_max > 0 then round(v_reading_score / v_reading_max * 100, 2) end
     ),
     'auto_scored', now()),
    (v_user, 'listening', 'diagnostic', v_attempt.id, v_listening_score, v_listening_max,
     case when v_listening_max > 0 then round(v_listening_score / v_listening_max * 100, 2) else null end,
     public.level_from_percentage(
       case when v_listening_max > 0 then round(v_listening_score / v_listening_max * 100, 2) end
     ),
     'auto_scored', now());

  if exists (
    select 1 from public.writing_submissions
     where diagnostic_attempt_id = v_attempt.id
       and user_id = v_user
       and status in ('submitted', 'under_review')
  ) then
    insert into public.skill_assessments
      (user_id, skill, source, source_id, raw_score, max_score, percentage, level, status, notes)
    values
      (v_user, 'writing', 'diagnostic', v_attempt.id, 0, 0, null, null, 'awaiting_review',
       'Inson (administrator) tomonidan baholanadi.');
  end if;

  if exists (
    select 1 from public.speaking_recordings
     where diagnostic_attempt_id = v_attempt.id
       and user_id = v_user
       and status in ('submitted', 'under_review')
  ) then
    insert into public.skill_assessments
      (user_id, skill, source, source_id, raw_score, max_score, percentage, level, status, notes)
    values
      (v_user, 'speaking', 'diagnostic', v_attempt.id, 0, 0, null, null, 'awaiting_review',
       'Inson (administrator) tomonidan baholanadi.');
  end if;

  update public.profiles
     set diagnostic_completed_at = coalesce(diagnostic_completed_at, now())
   where id = v_user;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', 'awaiting_review',
    'total_score', v_total,
    'max_score', v_max,
    'percentage', v_percentage,
    'reading', v_reading_score,
    'reading_max', v_reading_max,
    'listening', v_listening_score,
    'listening_max', v_listening_max
  );
end;
$$;

revoke all on function public.finalize_diagnostic(uuid) from public, anon;
grant execute on function public.finalize_diagnostic(uuid) to authenticated;
