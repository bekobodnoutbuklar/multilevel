-- ============================================================================
-- MULTILEVEL — 0003: functions & triggers
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Vocabulary normalisation: lower-case, strip punctuation, collapse spaces.
-- ---------------------------------------------------------------------------
create or replace function public.normalize_vocabulary_word(p_value text)
returns text
language sql
immutable
as $$
  select trim(
    both ' ' from
    regexp_replace(lower(coalesce(p_value, '')), '[^a-z0-9''-]+', ' ', 'g')
  );
$$;

create or replace function public.vocabulary_words_normalize()
returns trigger
language plpgsql
as $$
begin
  new.normalized = public.normalize_vocabulary_word(new.word);
  if new.normalized = '' then
    raise exception 'Vocabulary word cannot be empty after normalisation';
  end if;
  return new;
end;
$$;

create trigger vocabulary_words_normalize_trigger
  before insert or update of word on public.vocabulary_words
  for each row execute function public.vocabulary_words_normalize();

-- ---------------------------------------------------------------------------
-- Score -> CEFR band mapping.
-- These bands are MULTILEVEL's own internal, administrator-configurable
-- mapping. They are NOT an official Multilevel conversion table.
-- ---------------------------------------------------------------------------
create or replace function public.score_level_mapping()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select value -> 'bands' from public.system_settings where key = 'score_level_mapping'),
    '[{"min":0,"level":"A1"},{"min":35,"level":"A2"},{"min":50,"level":"B1"},
      {"min":65,"level":"B2"},{"min":80,"level":"C1"},{"min":92,"level":"C2"}]'::jsonb
  );
$$;

create or replace function public.level_from_percentage(p_percentage numeric)
returns public.cefr_level
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_band jsonb;
begin
  select b
    into v_band
    from jsonb_array_elements(public.score_level_mapping()) as b
   where (b ->> 'min')::numeric <= coalesce(p_percentage, 0)
   order by (b ->> 'min')::numeric desc
   limit 1;

  return coalesce((v_band ->> 'level')::public.cefr_level, 'A1');
end;
$$;

-- ---------------------------------------------------------------------------
-- New auth user bootstrap: profile + student role + preferences.
-- Admin accounts are never created here; roles are granted explicitly.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'student'), '@', 1)
  );

  insert into public.profiles (id, full_name, email)
  values (new.id, v_name, lower(coalesce(new.email, '')))
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'student')
  on conflict (user_id, role) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Streak bookkeeping. Called server-side after a completed study activity.
-- ---------------------------------------------------------------------------
create or replace function public.record_study_day(p_user_id uuid, p_date date default current_date)
returns public.study_streaks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.study_streaks;
  v_next integer;
begin
  select * into v_row from public.study_streaks where user_id = p_user_id;

  if not found then
    insert into public.study_streaks (user_id, current_streak, longest_streak, last_study_date)
    values (p_user_id, 1, 1, p_date)
    returning * into v_row;
    return v_row;
  end if;

  if v_row.last_study_date is null then
    v_next := 1;
  elsif v_row.last_study_date = p_date then
    v_next := v_row.current_streak;
  elsif v_row.last_study_date = p_date - 1 then
    v_next := v_row.current_streak + 1;
  else
    v_next := 1;
  end if;

  update public.study_streaks
     set current_streak = v_next,
         longest_streak = greatest(v_row.longest_streak, v_next),
         last_study_date = p_date,
         updated_at = now()
   where user_id = p_user_id
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Promote an existing account to admin. Only executable by the service role,
-- i.e. from a trusted server context / SQL editor — never from the browser.
-- ---------------------------------------------------------------------------
create or replace function public.grant_admin_by_email(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  select id into v_user_id from public.profiles where lower(email) = lower(p_email) limit 1;
  if v_user_id is null then
    raise exception 'No profile found for %', p_email;
  end if;

  insert into public.user_roles (user_id, role)
  values (v_user_id, 'admin')
  on conflict (user_id, role) do nothing;

  insert into public.audit_logs (actor_email, action, entity_type, entity_id, metadata)
  values (p_email, 'role.granted', 'user_roles', v_user_id, jsonb_build_object('role', 'admin'));
end;
$$;

revoke all on function public.grant_admin_by_email(text) from public, anon, authenticated;
grant execute on function public.grant_admin_by_email(text) to service_role;

-- ---------------------------------------------------------------------------
-- Guard: a user can never remove their own admin role through the API.
-- (RLS already forbids client writes to user_roles; this is defence in depth.)
-- ---------------------------------------------------------------------------
create or replace function public.guard_last_admin()
returns trigger
language plpgsql
as $$
declare
  v_admins integer;
begin
  if old.role = 'admin' then
    select count(*) into v_admins from public.user_roles where role = 'admin';
    if v_admins <= 1 then
      raise exception 'Cannot remove the last administrator';
    end if;
  end if;
  return old;
end;
$$;

create trigger user_roles_guard_last_admin
  before delete on public.user_roles
  for each row execute function public.guard_last_admin();

-- ---------------------------------------------------------------------------
-- Analytics helpers (server-side aggregates, RLS-safe because SECURITY INVOKER
-- functions still respect the caller's policies).
-- ---------------------------------------------------------------------------
create or replace function public.student_study_minutes(p_user_id uuid, p_from date, p_to date)
returns integer
language sql
stable
security invoker
as $$
  select coalesce(sum(duration_minutes), 0)::integer
  from public.study_sessions
  where user_id = p_user_id
    and started_at >= p_from::timestamptz
    and started_at < (p_to + 1)::timestamptz;
$$;
