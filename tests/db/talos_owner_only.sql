-- Talos Improvements is the owner's alone (20261213150000_talos_owner_only).
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213150000_talos_owner_only. Until then a second login
-- starts with talos on and can write a talos note. Before then, scripts/check-talos-owner-only.mjs
-- checks the same on a local copy (and the backfill, which this file can't see).
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.

select pg_temp.put('other', gen_random_uuid()::text);

-- ---- The owner ---------------------------------------------------------------------------

select pg_temp.put('o1', public.set_tab_archived('talos', true)::text);
select pg_temp.put('o2', public.set_tab_archived('talos', false)::text);
select pg_temp.ok('the owner archives and unarchives Talos Improvements',
  pg_temp.get('o1')::jsonb->>'status' in ('saved', 'unchanged') and pg_temp.get('o2')::jsonb->>'status' = 'saved'
  and not ((select 'talos' = any (archived_tabs) from public.settings)), pg_temp.get('o2'));
select pg_temp.ok('the owner adds a talos note',
  public.add_note('talos', '2099-01-01', 'Zz owner idea')->>'status' = 'saved');

-- ---- A second login ----------------------------------------------------------------------

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'talos-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a new user starts with Talos Improvements archived',
  (select 'talos' = any (archived_tabs) from public.settings), (select archived_tabs::text from public.settings));
select pg_temp.put('u', public.set_tab_archived('talos', false)::text);
select pg_temp.ok('set_tab_archived refuses to unarchive it',
  pg_temp.get('u')::jsonb->>'status' = 'refused' and (select 'talos' = any (archived_tabs) from public.settings), pg_temp.get('u'));
select pg_temp.ok('nor does writing settings directly take it out',
  pg_temp.err($$update public.settings set archived_tabs = '{}'$$) is not null
  or (select 'talos' = any (archived_tabs) from public.settings));
select pg_temp.ok('they still unarchive other tabs',
  public.set_tab_archived('runs', true)->>'status' = 'saved' and public.set_tab_archived('runs', false)->>'status' = 'saved');
select pg_temp.ok('add_note refuses a talos note',
  pg_temp.err($$select public.add_note('talos', '2099-01-01', 'Zz idea')$$) = '42501');
select pg_temp.ok('they still add other notes',
  public.add_note('content', '2099-01-01', 'Zz video')->>'status' = 'saved');
select pg_temp.ok('they see none of the owner''s talos notes',
  not exists (select 1 from public.notes where kind = 'talos'));
