-- ============================================================================
-- MULTILEVEL — 0015: explicit table privileges for new Supabase projects
-- ============================================================================
-- New Supabase projects no longer auto-grant privileges on the public schema
-- to anon/authenticated/service_role. Without these grants PostgREST returns
-- "permission denied for table ..." even when RLS policies would allow rows.
-- RLS (0004 + per-feature migrations) remains the row-level security layer;
-- these grants only make the tables reachable by the API roles at all.
--
-- Answer-key tables keep their column-level restriction from 0004: after the
-- blanket grant below, SELECT is revoked again and re-granted per column, so
-- correct answers / correctness flags never reach the browser pre-submission.

grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select, update on all sequences in schema public to authenticated;

grant execute on all functions in schema public to service_role;

-- Future tables created by the postgres role get the same baseline grants.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges for role postgres in schema public
  grant all on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select, update on sequences to authenticated;

-- Re-apply the answer-key column restrictions (see 0004).
revoke select on public.reading_questions from authenticated;
grant select (id, passage_id, prompt, question_type, options, points, sort_order, created_at)
  on public.reading_questions to authenticated;

revoke select on public.listening_questions from authenticated;
grant select (id, material_id, prompt, question_type, options, points, sort_order, created_at)
  on public.listening_questions to authenticated;

revoke select on public.mock_options from authenticated;
grant select (id, question_id, label, text, sort_order)
  on public.mock_options to authenticated;

revoke select on public.mock_questions from authenticated;
grant select (id, section_id, prompt, question_type, points, sort_order, created_at)
  on public.mock_questions to authenticated;
