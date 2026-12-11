-- Resume Studio, slice 4 (20261126110000_resume_extras): purging removed resume files.
-- The purged mark, what Storage may delete, how a purge meets Undo, and who may do it.
-- Objects are added straight to storage.objects (the app uploads through Storage). A
-- delete here runs as the Storage API's does: as the signed-in user, under RLS, with
-- storage.allow_delete_query set so Storage's guard against direct deletes lets it through.
--
-- Rows the owner already has may be purged inside this transaction too; it never commits,
-- so they're untouched. Assertions name this file's rows, never totals.

-- Fails until the owner applies 20261212100000_user_storage: files now go under the user's own
-- folder. A fresh object under a folder in the signed-in user's; returns its path. p_age
-- backdates it (orphans count only after a day).
create function pg_temp.pdf(p_folder text, p_age interval default '0'::interval) returns text
language plpgsql as $$
declare v_path text := (select auth.uid())::text || '/' || p_folder || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, metadata, created_at)
  values ('resumes', v_path, jsonb_build_object('size', 1200, 'mimetype', 'application/pdf'), now() - p_age);
  return v_path;
end $$;

-- Deletes one object as the current user, the way the Storage API does; returns how many went.
create function pg_temp.del(p_name text) returns int
language plpgsql as $$
declare n int;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'resumes' and name = p_name;
  get diagnostics n = row_count;
  perform set_config('storage.allow_delete_query', '', true);
  return n;
end $$;

create function pg_temp.stored(p_name text) returns boolean
language sql as $$ select exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_name) $$;

-- Runs p_sql as another role and claims; returns its SQLSTATE, or the int it returned as text.
create function pg_temp.as_role(p_role text, p_claims text, p_sql text) returns text
language plpgsql as $$
declare s text;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql into s;
  exception when others then
    s := sqlstate;
  end;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
  return s;
end $$;

-- ---- Setup: one application with a live file, a removed file and a second removed file --------
select pg_temp.put('app', (public.save_application('Zz Purge Co', 'Engineer', '2099-11-01', 'Applied', null)::jsonb->'row'->>'id'));

select pg_temp.put('live_path', pg_temp.pdf(pg_temp.get('app')));
select pg_temp.put('live', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.get('live_path'))::jsonb->'row'->>'id');
select pg_temp.put('gone_path', pg_temp.pdf(pg_temp.get('app')));
select pg_temp.put('gone', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.get('gone_path'))::jsonb->'row'->>'id');
select pg_temp.put('rm', public.remove_resume_file(pg_temp.get('gone')::uuid)::text);

-- Orphans: uploads no row references, one over a day old and one a few hours old.
select pg_temp.put('old_orphan', pg_temp.pdf(gen_random_uuid()::text, '2 days'));
select pg_temp.put('new_orphan', pg_temp.pdf(gen_random_uuid()::text, '3 hours'));
-- A third file, removed only after the owner opened the confirm step (another tab).
select pg_temp.put('late_path', pg_temp.pdf(pg_temp.get('app')));
select pg_temp.put('late', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.get('late_path'))::jsonb->'row'->>'id');
-- A fourth, removed before the confirm step, then restored and removed again in another tab.
select pg_temp.put('again_path', pg_temp.pdf(pg_temp.get('app')));
select pg_temp.put('again', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.get('again_path'))::jsonb->'row'->>'id');
select pg_temp.put('rm_again', public.remove_resume_file(pg_temp.get('again')::uuid)::text);

select pg_temp.ok('a new row starts unpurged',
  (select pdf_purged_at is null from public.application_resumes where id = pg_temp.get('live')::uuid));
select pg_temp.ok('the remove action logged pdf_purged_at (null) on both sides',
  (pg_temp.get('rm')::jsonb->'row') ? 'pdf_purged_at'
  and (select before ? 'pdf_purged_at' and after ? 'pdf_purged_at' from public.actions where id = (pg_temp.get('rm')::jsonb->>'action_id')::uuid));
select pg_temp.ok('every logged resume row carries pdf_purged_at, so Undo of older actions still works',
  not exists (select 1 from public.actions
              where table_name = 'application_resumes' and row_id is not null
                and ((after is not null and not after ? 'pdf_purged_at') or (before is not null and not before ? 'pdf_purged_at'))));

-- ---- Download all resumes: what it lists ----------------------------------------------------------
select pg_temp.ok('Download all lists the live PDF and not the removed one',
  pg_temp.get('live')::uuid in (select id from public.list_resume_pdfs())
  and pg_temp.get('gone')::uuid not in (select id from public.list_resume_pdfs()));
select pg_temp.ok('anon can''t list resume PDFs',
  pg_temp.as_role('anon', '{}', 'select count(*)::text from public.list_resume_pdfs()') = '42501');
select pg_temp.ok('another signed-in user lists none',
  pg_temp.as_role('authenticated', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    'select count(*)::text from public.list_resume_pdfs()') = '0');

-- ---- Before purging: Storage deletes nothing that a row still needs ----------------------------
select pg_temp.ok('a live resume''s file can''t be deleted', pg_temp.del(pg_temp.get('live_path')) = 0 and pg_temp.stored(pg_temp.get('live_path')));
select pg_temp.ok('a removed (not purged) resume''s file can''t be deleted, so Undo of the remove finds it',
  pg_temp.del(pg_temp.get('gone_path')) = 0 and pg_temp.stored(pg_temp.get('gone_path')));
select pg_temp.ok('an orphan under a day old can''t be deleted',
  pg_temp.del(pg_temp.get('new_orphan')) = 0 and pg_temp.stored(pg_temp.get('new_orphan')));

select pg_temp.ok('orphans: the old one is listed, the new one and attached files aren''t',
  pg_temp.get('old_orphan') in (select public.resume_orphan_paths())
  and pg_temp.get('new_orphan') not in (select public.resume_orphan_paths())
  and pg_temp.get('live_path') not in (select public.resume_orphan_paths())
  and pg_temp.get('gone_path') not in (select public.resume_orphan_paths()));

select pg_temp.put('st', public.resume_purge_status()::text);
select pg_temp.ok('the status counts the removed file and the old orphan',
  (pg_temp.get('st')::jsonb->>'removed')::int >= 1 and (pg_temp.get('st')::jsonb->>'orphans')::int >= 1
  and (pg_temp.get('st')::jsonb->>'files')::int >= 2, pg_temp.get('st'));
select pg_temp.ok('the status lists the removed row and the old orphan by id and path, for the confirm step',
  exists (select 1 from jsonb_array_elements(pg_temp.get('st')::jsonb->'rows') r
          where r->>'id' = pg_temp.get('gone') and (r->>'version')::int = public.resume_row_version(pg_temp.get('gone')::uuid))
  and (pg_temp.get('st')::jsonb->'orphan_paths') ? pg_temp.get('old_orphan')
  and not (pg_temp.get('st')::jsonb->'orphan_paths') ? pg_temp.get('new_orphan'));

-- Removed in another tab after the confirm step was shown.
select pg_temp.put('rm_late', public.remove_resume_file(pg_temp.get('late')::uuid)::text);
-- Undo, then Redo, of another removal in another tab: the row ends up removed again with the
-- very same deleted_at, but at a new version.
select pg_temp.put('undo_again', public.undo_action((pg_temp.get('rm_again')::jsonb->>'action_id')::uuid)::text);
select pg_temp.put('redo_again', public.undo_action((pg_temp.get('undo_again')::jsonb->>'redo_id')::uuid)::text);
select pg_temp.ok('(setup) Undo then Redo left the row removed at the same deleted_at',
  pg_temp.get('redo_again')::jsonb->>'status' = 'done'
  and (select deleted_at = (pg_temp.get('rm_again')::jsonb->'row'->>'deleted_at')::timestamptz
         from public.application_resumes where id = pg_temp.get('again')::uuid));
-- And a stray upload the confirm step didn't list (it turned up since).
select pg_temp.put('later_orphan', pg_temp.pdf(gen_random_uuid()::text, '3 days'));

-- What the confirm step showed, as the app passes it.
create function pg_temp.st_rows() returns jsonb language sql as $$ select pg_temp.get('st')::jsonb->'rows' $$;
create function pg_temp.st_orphans() returns text[] language sql as $$
  select array(select jsonb_array_elements_text(pg_temp.get('st')::jsonb->'orphan_paths')) $$;

-- ---- Purge, step 1: mark --------------------------------------------------------------------------
select pg_temp.put('p', public.begin_resume_purge(pg_temp.st_rows(), pg_temp.st_orphans())::text);
select pg_temp.ok('purge marks the removed rows and reports saved', pg_temp.get('p')::jsonb->>'status' = 'saved', pg_temp.get('p'));
select pg_temp.ok('a resume undone and redone after the confirm step isn''t purged (the confirm named an earlier version)',
  (select pdf_purged_at is null and deleted_at is not null from public.application_resumes where id = pg_temp.get('again')::uuid)
  and not (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('again_path'));
select pg_temp.ok('... and the purge reports it skipped, so the app doesn''t call it gone',
  (pg_temp.get('p')::jsonb->>'skipped')::int = 1, pg_temp.get('p'));
select pg_temp.ok('... and Undo of its remove still works',
  public.undo_action((pg_temp.get('rm_again')::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('the removed row is purged and still removed',
  (select pdf_purged_at is not null and deleted_at is not null from public.application_resumes where id = pg_temp.get('gone')::uuid));
select pg_temp.ok('the live row is untouched',
  (select pdf_purged_at is null and deleted_at is null from public.application_resumes where id = pg_temp.get('live')::uuid));
select pg_temp.ok('a resume removed after the confirm step was shown isn''t purged, and its file isn''t offered for deletion',
  (select pdf_purged_at is null from public.application_resumes where id = pg_temp.get('late')::uuid)
  and not (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('late_path'));
select pg_temp.ok('... and its file still can''t be deleted', pg_temp.del(pg_temp.get('late_path')) = 0);
select pg_temp.ok('... and Undo of its remove still works',
  public.undo_action((pg_temp.get('rm_late')::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('a stray upload the confirm step didn''t list isn''t offered for deletion or logged',
  not (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('later_orphan')
  and not (select (after->'orphans') ? pg_temp.get('later_orphan') from public.actions where id = (pg_temp.get('p')::jsonb->>'action_id')::uuid));
select pg_temp.ok('the paths to delete are the purged file and the old orphan, not the live file or the new orphan',
  (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('gone_path')
  and (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('old_orphan')
  and not (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('live_path')
  and not (pg_temp.get('p')::jsonb->'paths') ? pg_temp.get('new_orphan'));
select pg_temp.ok('purge records one actions row with before and after, and no row id (not undoable)',
  (select row_id is null and table_name = 'application_resumes'
          and exists (select 1 from jsonb_array_elements(before->'purge') b where b->>'id' = pg_temp.get('gone') and b->>'pdf_purged_at' is null)
          and exists (select 1 from jsonb_array_elements(after->'purge') a where a->>'id' = pg_temp.get('gone') and a->>'pdf_purged_at' is not null)
          and (after->'orphans') ? pg_temp.get('old_orphan')
     from public.actions where id = (pg_temp.get('p')::jsonb->>'action_id')::uuid));

-- ---- Purge, step 2: Storage may delete what step 1 released -----------------------------------
select pg_temp.ok('another signed-in user can''t delete the purged file',
  pg_temp.as_role('authenticated', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    format('select pg_temp.del(%L)::text', pg_temp.get('gone_path'))) = '0'
  and pg_temp.stored(pg_temp.get('gone_path')));
select pg_temp.ok('anon can''t delete the purged file',
  coalesce(pg_temp.as_role('anon', '{}', format('select pg_temp.del(%L)::text', pg_temp.get('gone_path'))), '0') in ('0', '42501')
  and pg_temp.stored(pg_temp.get('gone_path')));
select pg_temp.ok('the status counts the purged file still stored as leftover',
  (public.resume_purge_status()->>'leftover')::int >= 1);
select pg_temp.put('p_retry', public.begin_resume_purge('[]', '{}')::text);
select pg_temp.ok('a purge that only retries leftover files still releases them and logs an actions row',
  (pg_temp.get('p_retry')::jsonb->'paths') ? pg_temp.get('gone_path')
  and (select (after->'paths') ? pg_temp.get('gone_path') and row_id is null
         from public.actions where id = (pg_temp.get('p_retry')::jsonb->>'action_id')::uuid), pg_temp.get('p_retry'));
select pg_temp.ok('the owner can delete the purged file', pg_temp.del(pg_temp.get('gone_path')) = 1 and not pg_temp.stored(pg_temp.get('gone_path')));
select pg_temp.ok('the owner can delete the old orphan', pg_temp.del(pg_temp.get('old_orphan')) = 1);
select pg_temp.ok('the live file still can''t be deleted after a purge', pg_temp.del(pg_temp.get('live_path')) = 0);
select pg_temp.ok('the new orphan still can''t be deleted', pg_temp.del(pg_temp.get('new_orphan')) = 0);

-- ---- Undo meets a purge -------------------------------------------------------------------------------
select pg_temp.put('u', public.undo_action((pg_temp.get('rm')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('Undo of removing a purged file reports a conflict', pg_temp.get('u')::jsonb->>'status' = 'conflict', pg_temp.get('u'));
select pg_temp.ok('... and the row stays removed and purged',
  (select deleted_at is not null and pdf_purged_at is not null from public.application_resumes where id = pg_temp.get('gone')::uuid));
select pg_temp.ok('... and it never lists again',
  not exists (select 1 from public.list_resume_files(pg_temp.get('app')::uuid, null) f where f.id = pg_temp.get('gone')::uuid));
select pg_temp.ok('the purge action itself can''t be undone',
  public.undo_action((pg_temp.get('p')::jsonb->>'action_id')::uuid)->>'status' = 'unsupported');
select pg_temp.ok('a purged row can''t be restored by a direct write (keep_resume_purged)',
  pg_temp.err(format('update public.application_resumes set deleted_at = null where id = %L', pg_temp.get('gone'))) = '23514');
select pg_temp.ok('a purged row can''t be un-purged by a direct write',
  pg_temp.err(format('update public.application_resumes set pdf_purged_at = null where id = %L', pg_temp.get('gone'))) = '23514');
select pg_temp.ok('a row can''t be purged while live (purged_stays_removed)',
  pg_temp.err(format('update public.application_resumes set pdf_purged_at = now() where id = %L', pg_temp.get('live'))) = '23514');
select pg_temp.ok('the name of a purged file is still taken (names never repeat)',
  exists (select 1 from public.application_resumes where id = pg_temp.get('gone')::uuid and pdf_name is not null));

-- Undo of a plain remove (not purged) still works.
select pg_temp.put('rm2', public.remove_resume_file(pg_temp.get('live')::uuid)::text);
select pg_temp.ok('Undo of a remove that wasn''t purged reports done',
  public.undo_action((pg_temp.get('rm2')::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('... and restores it',
  (select deleted_at is null from public.application_resumes where id = pg_temp.get('live')::uuid));

-- Nothing new to mark: no further rows marked.
select pg_temp.put('p2', public.begin_resume_purge(pg_temp.st_rows(), pg_temp.st_orphans())::text);
select pg_temp.ok('a second purge marks nothing new',
  (pg_temp.get('p2')::jsonb->>'marked')::int = 0
  and not (pg_temp.get('p2')::jsonb->'paths') ? pg_temp.get('gone_path'), pg_temp.get('p2'));

-- ---- Who may purge ----------------------------------------------------------------------------------
select pg_temp.ok('anon can''t begin a purge',
  pg_temp.as_role('anon', '{}', 'select public.begin_resume_purge(''{}'', ''{}'')::text') = '42501');
select pg_temp.ok('anon can''t read the purge status',
  pg_temp.as_role('anon', '{}', 'select public.resume_purge_status()::text') = '42501');
select pg_temp.ok('anon can''t list orphans',
  pg_temp.as_role('anon', '{}', 'select count(*)::text from public.resume_orphan_paths()') = '42501');
select pg_temp.put('rm3', public.remove_resume_file(pg_temp.get('live')::uuid)::text);
select pg_temp.ok('another signed-in user''s purge marks none of the owner''s rows',
  pg_temp.as_role('authenticated', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    format('select (public.begin_resume_purge(%L::jsonb, ''{}'')->>''marked'')',
      jsonb_build_array(jsonb_build_object('id', pg_temp.get('live'), 'version', public.resume_row_version(pg_temp.get('live')::uuid))))) = '0'
  and (select pdf_purged_at is null from public.application_resumes where id = pg_temp.get('live')::uuid));
select pg_temp.ok('another signed-in user sees no orphans',
  pg_temp.as_role('authenticated', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    'select count(*)::text from public.resume_orphan_paths()') = '0');
select pg_temp.ok('still no DELETE on application_resumes',
  pg_temp.err($$delete from public.application_resumes where false$$) = '42501');
select pg_temp.ok('no update policy on the resumes bucket (a file is never replaced)',
  not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
              and cmd = 'UPDATE' and qual like '%resumes%'));
select pg_temp.ok('undoable_table still covers application_resumes and resume_templates',
  public.undoable_table('application_resumes') and public.undoable_table('resume_templates'));


-- ---- Retry of a lost attach response: is the path already recorded? ----------------------------
select pg_temp.ok('resume_path_state: live, removed (and purged), and never attached',
  public.resume_path_state(pg_temp.get('late_path')) = 'live'
  and public.resume_path_state(pg_temp.get('gone_path')) = 'removed'
  and public.resume_path_state(pg_temp.get('new_orphan')) = 'none');
select pg_temp.ok('anon can''t ask resume_path_state',
  pg_temp.as_role('anon', '{}', format('select public.resume_path_state(%L)', pg_temp.get('late_path'))) = '42501');
select pg_temp.ok('another signed-in user sees none of the owner''s paths',
  pg_temp.as_role('authenticated', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    format('select public.resume_path_state(%L)', pg_temp.get('late_path'))) = 'none');
