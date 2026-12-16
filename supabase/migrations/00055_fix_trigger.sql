-- ============================================================================
-- MULTILEVEL — 00055: vocabulary normalize trigger fix
-- Recreates the normalize functions and the BEFORE INSERT trigger that fills
-- `normalized` from `word` (seed inserts in 0006 rely on it).
-- Safe to run even if they already exist.
-- ============================================================================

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

drop trigger if exists vocabulary_words_normalize_trigger on public.vocabulary_words;

create trigger vocabulary_words_normalize_trigger
  before insert or update of word on public.vocabulary_words
  for each row execute function public.vocabulary_words_normalize();
