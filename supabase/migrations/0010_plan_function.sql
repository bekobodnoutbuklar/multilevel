-- ============================================================================
-- MULTILEVEL — 0010: atomic daily plan creation
-- A plan and its tasks must be written together. The browser may only create
-- its own plan (RLS still applies because the function is SECURITY INVOKER),
-- and a second call for the same date returns the existing plan unchanged.
-- ============================================================================

create or replace function public.create_daily_plan(
  p_plan_date date,
  p_timezone text,
  p_available_minutes integer,
  p_total_minutes integer,
  p_algorithm_version text,
  p_tasks jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_plan_id uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if p_tasks is null or jsonb_typeof(p_tasks) <> 'array' then
    raise exception 'Tasks must be a JSON array' using errcode = '22023';
  end if;

  insert into public.daily_plans
    (user_id, plan_date, timezone, available_minutes, total_minutes, algorithm_version)
  values
    (v_user, p_plan_date, coalesce(nullif(p_timezone, ''), 'Asia/Tashkent'),
     greatest(coalesce(p_available_minutes, 0), 0),
     greatest(coalesce(p_total_minutes, 0), 0),
     coalesce(nullif(p_algorithm_version, ''), 'v1'))
  on conflict (user_id, plan_date) do nothing
  returning id into v_plan_id;

  if v_plan_id is null then
    select id into v_plan_id
      from public.daily_plans
     where user_id = v_user and plan_date = p_plan_date;
    return v_plan_id;
  end if;

  insert into public.daily_plan_tasks
    (plan_id, user_id, activity_type, skill, title, description, duration_minutes,
     priority, sort_order, content_type, content_id, start_time)
  select
    v_plan_id,
    v_user,
    t.activity_type::public.activity_type,
    nullif(t.skill, '')::public.skill,
    t.title,
    t.description,
    t.duration_minutes,
    coalesce(t.priority, 0),
    coalesce(t.sort_order, 0),
    nullif(t.content_type, ''),
    nullif(t.content_id, '')::uuid,
    nullif(t.start_time, '')::time
  from jsonb_to_recordset(p_tasks) as t(
    activity_type text,
    skill text,
    title text,
    description text,
    duration_minutes integer,
    priority numeric,
    sort_order integer,
    content_type text,
    content_id text,
    start_time text
  );

  return v_plan_id;
end;
$$;

revoke all on function public.create_daily_plan(date, text, integer, integer, text, jsonb)
  from public, anon;
grant execute on function public.create_daily_plan(date, text, integer, integer, text, jsonb)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Streak update for the caller's own timezone. The raw function accepts any
-- user id and is therefore reserved for trusted server code; students reach it
-- only through this wrapper.
-- ---------------------------------------------------------------------------
create or replace function public.record_my_study_day()
returns public.study_streaks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_timezone text;
  v_date date;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select coalesce(nullif(timezone, ''), 'Asia/Tashkent')
    into v_timezone
    from public.profiles
   where id = v_user;

  v_date := (now() at time zone coalesce(v_timezone, 'Asia/Tashkent'))::date;
  return public.record_study_day(v_user, v_date);
end;
$$;

revoke all on function public.record_my_study_day() from public, anon;
grant execute on function public.record_my_study_day() to authenticated;

revoke all on function public.record_study_day(uuid, date) from public, anon, authenticated;
grant execute on function public.record_study_day(uuid, date) to service_role;

