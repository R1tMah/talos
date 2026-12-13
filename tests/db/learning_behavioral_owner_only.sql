-- Learning and Behavioral Mocks are the owner's alone (20261213160000_learning_behavioral_owner_only).
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213160000_learning_behavioral_owner_only. Until then a
-- second login can unarchive both and start a curriculum or a mock. Before then,
-- scripts/check-learning-behavioral-owner-only.mjs checks the same on a local copy (and the
-- backfill, which this file can't see).
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.

select pg_temp.put('other', gen_random_uuid()::text);

-- ---- The owner ---------------------------------------------------------------------------

select pg_temp.put('o1', public.set_tab_archived('learning', true)::text);
select pg_temp.put('o2', public.set_tab_archived('learning', false)::text);
select pg_temp.put('o3', public.set_tab_archived('behavioral', true)::text);
select pg_temp.put('o4', public.set_tab_archived('behavioral', false)::text);
select pg_temp.ok('the owner archives and unarchives Learning and Behavioral Mocks',
  pg_temp.get('o2')::jsonb->>'status' = 'saved' and pg_temp.get('o4')::jsonb->>'status' = 'saved'
  and not ((select archived_tabs && array['learning', 'behavioral'] from public.settings)), pg_temp.get('o2') || pg_temp.get('o4'));
select pg_temp.ok('the owner starts a curriculum and a mock',
  pg_temp.err($$insert into public.curriculums (topic, cadence) values ('Zz topic', '{1}')$$) is null
  and pg_temp.err($$insert into public.mock_sessions (role) values ('Zz role')$$) is null);

-- ---- A second login ----------------------------------------------------------------------

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'learning-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a new user starts with Learning and Behavioral Mocks archived',
  (select archived_tabs @> array['learning', 'behavioral'] from public.settings), (select archived_tabs::text from public.settings));
select pg_temp.put('u1', public.set_tab_archived('learning', false)::text);
select pg_temp.put('u2', public.set_tab_archived('behavioral', false)::text);
select pg_temp.ok('set_tab_archived refuses to unarchive either',
  pg_temp.get('u1')::jsonb->>'status' = 'refused' and pg_temp.get('u2')::jsonb->>'status' = 'refused'
  and (select archived_tabs @> array['learning', 'behavioral'] from public.settings), pg_temp.get('u1') || pg_temp.get('u2'));
select pg_temp.ok('nor does writing settings directly take them out',
  pg_temp.err($$update public.settings set archived_tabs = '{}'$$) is not null
  or (select archived_tabs @> array['learning', 'behavioral'] from public.settings));
select pg_temp.ok('they still unarchive other tabs',
  public.set_tab_archived('runs', true)->>'status' = 'saved' and public.set_tab_archived('runs', false)->>'status' = 'saved');
select pg_temp.ok('they can''t start a curriculum',
  pg_temp.err($$insert into public.curriculums (topic, cadence) values ('Zz topic', '{1}')$$) = '42501');
select pg_temp.ok('they can''t start a mock',
  pg_temp.err($$insert into public.mock_sessions (role) values ('Zz role')$$) = '42501');
select pg_temp.ok('they see none of the owner''s curriculums or mocks',
  not exists (select 1 from public.curriculums) and not exists (select 1 from public.mock_sessions));
