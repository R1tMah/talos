-- Custom journals: CRUD, collision refusals, notes link, Undo, and per-user RLS
-- (20261213220000_custom_journals.sql). Passes once that migration is applied.

-- ---- CRUD & collisions -------------------------------------------------------------------

select pg_temp.put('j1', public.add_journal('  Dreams  ')::text);
select pg_temp.put('j1_id', pg_temp.get('j1')::jsonb->'row'->>'id');
select pg_temp.put('j1_act', pg_temp.get('j1')::jsonb->>'action_id');
select pg_temp.ok('add_journal saves trimmed name and logs action',
  pg_temp.get('j1')::jsonb->>'status' = 'saved'
  and pg_temp.get('j1_act') is not null
  and (select name = 'Dreams' from public.journals where id = pg_temp.get('j1_id')::uuid));

select pg_temp.ok('duplicate live journal name (any case) is refused as conflict',
  public.add_journal('dreams')->>'status' = 'conflict');
select pg_temp.ok('reserved built-in journal or tab word is refused',
  public.add_journal('Personal')->>'status' = 'reserved'
  and public.add_journal('Work Journal')->>'status' = 'reserved'
  and public.add_journal('leetcode')->>'status' = 'reserved');
select pg_temp.ok('blank or colon name is invalid',
  public.add_journal('   ')->>'status' = 'invalid'
  and public.add_journal('foo:bar')->>'status' = 'invalid');

-- ---- Notes link & built-ins unchanged ----------------------------------------------------

select pg_temp.put('n_custom', public.add_note('custom', '2099-11-01', 'Flew over mountains', 'manual', pg_temp.get('j1_id')::uuid)::text);
select pg_temp.ok('add_note saves custom journal note with journal_id',
  pg_temp.get('n_custom')::jsonb->>'status' = 'saved'
  and (select kind = 'custom' and journal_id = pg_temp.get('j1_id')::uuid
       from public.notes where id = (pg_temp.get('n_custom')::jsonb->'row'->>'id')::uuid));

select pg_temp.ok('built-in add_note still works without p_journal_id',
  public.add_note('personal', '2099-11-01', 'Built-in still works')->>'status' = 'saved');
select pg_temp.ok('custom kind without journal_id is not_found',
  public.add_note('custom', '2099-11-01', 'Orphan')->>'status' = 'not_found');
select pg_temp.ok('built-in kind with journal_id is invalid',
  public.add_note('personal', '2099-11-01', 'Mismatch', 'manual', pg_temp.get('j1_id')::uuid)->>'status' = 'invalid');

-- ---- Rename, soft delete & Undo ----------------------------------------------------------

select pg_temp.put('j1_ren', public.rename_journal(pg_temp.get('j1_id')::uuid, 'Lucid Dreams')::text);
select pg_temp.ok('rename_journal updates name and logs action',
  pg_temp.get('j1_ren')::jsonb->>'status' = 'saved'
  and (select name = 'Lucid Dreams' from public.journals where id = pg_temp.get('j1_id')::uuid));
select pg_temp.ok('rename to reserved name is refused',
  public.rename_journal(pg_temp.get('j1_id')::uuid, 'Content')->>'status' = 'reserved');

select pg_temp.ok('journals is undoable', public.undoable_table('journals'));
select public.undo_action((pg_temp.get('j1_ren')::jsonb->>'action_id')::uuid);
select pg_temp.ok('undoing rename restores previous name',
  (select name = 'Dreams' from public.journals where id = pg_temp.get('j1_id')::uuid));

select pg_temp.put('j1_del', public.remove_journal(pg_temp.get('j1_id')::uuid)::text);
select pg_temp.ok('remove_journal soft-deletes journal while keeping its notes',
  pg_temp.get('j1_del')::jsonb->>'status' = 'saved'
  and (select deleted_at is not null from public.journals where id = pg_temp.get('j1_id')::uuid)
  and (select deleted_at is null from public.notes where id = (pg_temp.get('n_custom')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('add_note refuses a deleted custom journal',
  public.add_note('custom', '2099-11-01', 'Too late', 'manual', pg_temp.get('j1_id')::uuid)->>'status' = 'not_found');

select public.undo_action((pg_temp.get('j1_del')::jsonb->>'action_id')::uuid);
select pg_temp.ok('undoing remove_journal restores the journal',
  (select deleted_at is null from public.journals where id = pg_temp.get('j1_id')::uuid));

-- ---- Multi-user RLS ----------------------------------------------------------------------

select pg_temp.put('other_user', gen_random_uuid()::text);
reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other_user')::uuid, 'custom-journals-rls@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other_user'), 'role', 'authenticated')::text, true);

select pg_temp.ok('second user cannot see owner''s custom journals or notes',
  (select count(*) = 0 from public.journals where id = pg_temp.get('j1_id')::uuid)
  and (select count(*) = 0 from public.notes where journal_id = pg_temp.get('j1_id')::uuid));
select pg_temp.ok('second user cannot rename or remove owner''s journal',
  public.rename_journal(pg_temp.get('j1_id')::uuid, 'Hijack')->>'status' = 'not_found'
  and public.remove_journal(pg_temp.get('j1_id')::uuid)->>'status' = 'not_found');
select pg_temp.ok('second user cannot add a note to owner''s journal',
  public.add_note('custom', '2099-11-01', 'Cross-user', 'manual', pg_temp.get('j1_id')::uuid)->>'status' = 'not_found'
  and pg_temp.err(format($$insert into public.notes (kind, logical_date, body, journal_id) values ('custom', '2099-11-01', 'Direct', %L)$$, pg_temp.get('j1_id'))) = '42501');
select pg_temp.ok('second user can create their own journal with the same name',
  public.add_journal('Dreams')->>'status' = 'saved');
