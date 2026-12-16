-- ============================================================================
-- MULTILEVEL — 0011: reading & listening practice attempts
-- ============================================================================
-- Practice attempts are scored exclusively inside SECURITY DEFINER functions.
-- Answer keys never reach the browser before submission, and a student can
-- only read their own attempts.

create table public.practice_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill public.skill not null,
  content_type text not null check (content_type in ('reading_passage', 'listening_material')),
  content_id uuid not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'expired')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  score numeric(7, 2) not null default 0 check (score >= 0),
  max_score numeric(7, 2) not null default 0 check (max_score >= 0),
  percentage numeric(5, 2),
  created_at timestamptz not null default now(),
  constraint practice_attempts_skill_content_check check (
    (skill = 'reading' and content_type = 'reading_passage')
    or (skill = 'listening' and content_type = 'listening_material')
  )
);

create index practice_attempts_user_idx
  on public.practice_attempts (user_id, started_at desc);

create unique index practice_attempts_one_active_idx
  on public.practice_attempts (user_id, content_type, content_id)
  where status = 'in_progress';

create table public.practice_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.practice_attempts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null,
  selected_option_ids text[] not null default '{}',
  answer_text text,
  is_correct boolean,
  points numeric(5, 2) not null default 0 check (points >= 0),
  max_points numeric(5, 2) not null default 0 check (max_points >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index practice_answers_attempt_idx on public.practice_answers (attempt_id);

-- ---------------------------------------------------------------------------
-- Start (or resume) an attempt.
-- ---------------------------------------------------------------------------
create or replace function public.start_practice_attempt(
  p_skill public.skill,
  p_content_type text,
  p_content_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt_id uuid;
  v_available boolean := false;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  if p_skill = 'reading' and p_content_type = 'reading_passage' then
    select exists (
      select 1 from public.reading_passages
       where id = p_content_id and status = 'published'
    ) into v_available;
  elsif p_skill = 'listening' and p_content_type = 'listening_material' then
    select exists (
      select 1 from public.listening_materials
       where id = p_content_id and status = 'published'
    ) into v_available;
  else
    raise exception 'Unsupported practice skill/content combination';
  end if;

  if not v_available then
    raise exception 'Content is not available';
  end if;

  select id
    into v_attempt_id
    from public.practice_attempts
   where user_id = v_user
     and content_type = p_content_type
     and content_id = p_content_id
     and status = 'in_progress'
   order by started_at desc
   limit 1;

  if v_attempt_id is not null then
    return v_attempt_id;
  end if;

  insert into public.practice_attempts (user_id, skill, content_type, content_id)
  values (v_user, p_skill, p_content_type, p_content_id)
  returning id into v_attempt_id;

  return v_attempt_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Submit answers. Scoring joins the authoritative question rows, so neither
-- points nor correctness can be supplied by the client.
-- ---------------------------------------------------------------------------
create or replace function public.submit_practice_attempt(
  p_attempt_id uuid,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.practice_attempts%rowtype;
  v_item jsonb;
  v_question_id uuid;
  v_selected text[];
  v_answer_text text;
  v_points numeric;
  v_correct boolean;
  v_question_points numeric;
  v_question_type public.question_type;
  v_correct_ids text[];
  v_total numeric := 0;
  v_max numeric := 0;
  v_correct_count integer := 0;
  v_total_count integer := 0;
  v_percentage numeric;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  select *
    into v_attempt
    from public.practice_attempts
   where id = p_attempt_id and user_id = v_user
   for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'Attempt has already been submitted';
  end if;

  if jsonb_typeof(coalesce(p_answers, '[]'::jsonb)) <> 'array' then
    raise exception 'Answers must be an array';
  end if;

  delete from public.practice_answers where attempt_id = v_attempt.id;

  for v_item in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb))
  loop
    begin
      v_question_id := (v_item ->> 'question_id')::uuid;
    exception when others then
      continue;
    end;

    v_selected := coalesce(
      array(
        select jsonb_array_elements_text(coalesce(v_item -> 'selected_option_ids', '[]'::jsonb))
      ),
      '{}'::text[]
    );
    v_answer_text := nullif(btrim(coalesce(v_item ->> 'answer_text', '')), '');

    v_points := null;
    v_correct := null;
    v_question_points := 0;
    v_correct_ids := '{}'::text[];
    v_question_type := 'multiple_choice';

    if v_attempt.skill = 'reading' then
      select q.points, q.question_type, q.correct_option_ids
        into v_question_points, v_question_type, v_correct_ids
        from public.reading_questions q
        join public.reading_passages p on p.id = q.passage_id
       where q.id = v_question_id
         and q.passage_id = v_attempt.content_id
         and p.status = 'published';
    else
      select q.points, q.question_type, q.correct_option_ids
        into v_question_points, v_question_type, v_correct_ids
        from public.listening_questions q
        join public.listening_materials m on m.id = q.material_id
       where q.id = v_question_id
         and q.material_id = v_attempt.content_id
         and m.status = 'published';
    end if;

    if v_question_points is null then
      continue;
    end if;

    if v_question_type in ('gap_fill', 'short_answer') then
      v_correct := exists (
        select 1
          from unnest(v_correct_ids) as expected
         where lower(btrim(expected)) = lower(coalesce(v_answer_text, ''))
      );
    else
      v_correct :=
        coalesce(v_selected, '{}'::text[]) @> coalesce(v_correct_ids, '{}'::text[])
        and coalesce(v_selected, '{}'::text[]) <@ coalesce(v_correct_ids, '{}'::text[])
        and array_length(coalesce(v_correct_ids, '{}'::text[]), 1) is not null;
    end if;

    v_points := case when v_correct then v_question_points else 0 end;

    insert into public.practice_answers
      (attempt_id, user_id, question_id, selected_option_ids, answer_text,
       is_correct, points, max_points)
    values
      (v_attempt.id, v_user, v_question_id, coalesce(v_selected, '{}'::text[]),
       v_answer_text, v_correct, v_points, v_question_points)
    on conflict (attempt_id, question_id) do update
      set selected_option_ids = excluded.selected_option_ids,
          answer_text = excluded.answer_text,
          is_correct = excluded.is_correct,
          points = excluded.points,
          max_points = excluded.max_points,
          updated_at = now();

    v_total := v_total + v_points;
    v_max := v_max + v_question_points;
    v_total_count := v_total_count + 1;
    if v_correct then
      v_correct_count := v_correct_count + 1;
    end if;
  end loop;

  v_percentage := case when v_max > 0 then round(v_total / v_max * 100, 2) else null end;

  update public.practice_attempts
     set status = 'submitted',
         submitted_at = now(),
         duration_seconds = greatest(0, extract(epoch from now() - started_at)::int),
         score = v_total,
         max_score = v_max,
         percentage = v_percentage
   where id = v_attempt.id;

  delete from public.skill_assessments
   where user_id = v_user
     and source = 'practice'
     and source_id = v_attempt.id;

  if v_max > 0 then
    insert into public.skill_assessments
      (user_id, skill, source, source_id, raw_score, max_score, percentage, level, status, assessed_at, notes)
    values
      (v_user, v_attempt.skill, 'practice', v_attempt.id, v_total, v_max, v_percentage,
       public.level_from_percentage(v_percentage), 'auto_scored', now(),
       'Amaliy mashq natijasi.');
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', 'submitted',
    'score', v_total,
    'max_score', v_max,
    'percentage', v_percentage,
    'correct_count', v_correct_count,
    'total_count', v_total_count
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Post-submission review. Correct answers and explanations are only returned
-- to the owner after the attempt is submitted.
-- ---------------------------------------------------------------------------
create or replace function public.get_practice_review(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.practice_attempts%rowtype;
  v_items jsonb;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  select *
    into v_attempt
    from public.practice_attempts
   where id = p_attempt_id and user_id = v_user;

  if not found then
    raise exception 'Attempt not found';
  end if;

  if v_attempt.status <> 'submitted' then
    raise exception 'Attempt has not been submitted';
  end if;

  if v_attempt.skill = 'reading' then
    select coalesce(jsonb_agg(item order by sort_order), '[]'::jsonb)
      into v_items
      from (
        select q.sort_order,
               jsonb_build_object(
                 'question_id', q.id,
                 'prompt', q.prompt,
                 'question_type', q.question_type,
                 'options', q.options,
                 'correct_option_ids', q.correct_option_ids,
                 'explanation', q.explanation,
                 'selected_option_ids', coalesce(a.selected_option_ids, '{}'::text[]),
                 'answer_text', a.answer_text,
                 'is_correct', coalesce(a.is_correct, false),
                 'points', coalesce(a.points, 0),
                 'max_points', q.points
               ) as item
          from public.reading_questions q
          left join public.practice_answers a
            on a.question_id = q.id and a.attempt_id = v_attempt.id
         where q.passage_id = v_attempt.content_id
      ) rows;
  else
    select coalesce(jsonb_agg(item order by sort_order), '[]'::jsonb)
      into v_items
      from (
        select q.sort_order,
               jsonb_build_object(
                 'question_id', q.id,
                 'prompt', q.prompt,
                 'question_type', q.question_type,
                 'options', q.options,
                 'correct_option_ids', q.correct_option_ids,
                 'explanation', q.explanation,
                 'selected_option_ids', coalesce(a.selected_option_ids, '{}'::text[]),
                 'answer_text', a.answer_text,
                 'is_correct', coalesce(a.is_correct, false),
                 'points', coalesce(a.points, 0),
                 'max_points', q.points
               ) as item
          from public.listening_questions q
          left join public.practice_answers a
            on a.question_id = q.id and a.attempt_id = v_attempt.id
         where q.material_id = v_attempt.content_id
      ) rows;
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'skill', v_attempt.skill,
    'score', v_attempt.score,
    'max_score', v_attempt.max_score,
    'percentage', v_attempt.percentage,
    'submitted_at', v_attempt.submitted_at,
    'items', v_items
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security & grants
-- ---------------------------------------------------------------------------
alter table public.practice_attempts enable row level security;
alter table public.practice_answers enable row level security;

revoke all on public.practice_attempts from anon, authenticated;
revoke all on public.practice_answers from anon, authenticated;
grant select on public.practice_attempts to authenticated;
grant select on public.practice_answers to authenticated;

create policy "practice_attempts_select_own" on public.practice_attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "practice_answers_select_own" on public.practice_answers
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

grant execute on function public.start_practice_attempt(public.skill, text, uuid) to authenticated;
grant execute on function public.submit_practice_attempt(uuid, jsonb) to authenticated;
grant execute on function public.get_practice_review(uuid) to authenticated;
