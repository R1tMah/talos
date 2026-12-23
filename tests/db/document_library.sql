-- Document library (20261223170000_document_library): a document made with its first version
-- in one call, versions added, duplicated, archived and removed with Undo, a version's content
-- refused any change, a version linked to a to-apply item keeping its opportunity and snapshot
-- through applying and later library changes, and another user denied all of it.
--
-- PASSES ONLY ONCE THE OWNER APPLIES THE MIGRATION. Until then this file fails (there is no
-- documents table). Before then, scripts/check-document-library.mjs checks the same on a local
-- copy, including legacy files and account deletion.
--
-- Works as two logins created inside the transaction, so it reads only their own rows and never
-- the owner's. Objects are added straight to storage.objects (the app uploads through Storage).

select pg_temp.put('a', gen_random_uuid()::text);
select pg_temp.put('b', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role) values
  (pg_temp.get('a')::uuid, 'doc-a@example.invalid', 'authenticated', 'authenticated'),
  (pg_temp.get('b')::uuid, 'doc-b@example.invalid', 'authenticated', 'authenticated');
select pg_temp.ok('the bucket is private, 10 MB, with job attachments'' types',
  (select not public and file_size_limit = 10485760 and allowed_mime_types = public.job_attachment_types()
   from storage.buckets where id = 'documents'));
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);

-- A fresh object in a document's folder, in the signed-in user's; returns its path.
create function pg_temp.doc_obj(p_doc text, p_mime text default 'application/pdf', p_size int default 1200) returns text
language plpgsql as $$
declare v_path text := (select auth.uid())::text || '/' || p_doc || '/' || gen_random_uuid()::text;
begin
  insert into storage.objects (bucket_id, name, metadata) values ('documents', v_path, jsonb_build_object('size', p_size, 'mimetype', p_mime));
  return v_path;
end $$;

-- ---- Create with its first version -----------------------------------------------------------
select pg_temp.put('doc', gen_random_uuid()::text);
select pg_temp.put('p1', pg_temp.doc_obj(pg_temp.get('doc')));
select pg_temp.put('c', public.create_document('resume', 'ZZ General resume', pg_temp.get('doc')::uuid, pg_temp.get('p1'), 'Resume.pdf',
                                               p_label => 'Fall 2026')::text);
select pg_temp.put('v1', pg_temp.get('c')::jsonb->'version'->>'id');
select pg_temp.ok('create with a file: the document, its version as the working copy, three actions',
  pg_temp.get('c')::jsonb->>'status' = 'saved'
  and jsonb_array_length(pg_temp.get('c')::jsonb->'action_ids') = 3
  and (select current_version_id::text = pg_temp.get('v1') from public.documents where id::text = pg_temp.get('doc'))
  and (select source = 'upload' and file_type = 'application/pdf' and file_bytes = 1200 from public.document_versions where id::text = pg_temp.get('v1')),
  pg_temp.get('c'));
select pg_temp.ok('a retry of the same create is saved with no action',
  public.create_document('resume', 'ZZ General resume', pg_temp.get('doc')::uuid, pg_temp.get('p1'), 'Resume.pdf')->'action_id' = 'null'::jsonb);
select pg_temp.ok('a file that wasn''t uploaded is refused',
  public.add_document_version(pg_temp.get('doc')::uuid, pg_temp.get('a') || '/' || pg_temp.get('doc') || '/' || gen_random_uuid()::text, 'x.pdf')->>'status' = 'invalid');
select pg_temp.ok('an HTML file is refused',
  public.add_document_version(pg_temp.get('doc')::uuid, pg_temp.doc_obj(pg_temp.get('doc'), 'text/html'), 'x.html')->>'status' = 'invalid');

-- ---- Versions --------------------------------------------------------------------------------
select pg_temp.put('add', public.add_document_version(pg_temp.get('doc')::uuid,
  pg_temp.doc_obj(pg_temp.get('doc'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'Resume v2.docx', p_label => 'v2')::text);
select pg_temp.put('v2', pg_temp.get('add')::jsonb->'row'->>'id');
select pg_temp.ok('a new version becomes the working copy',
  (select current_version_id::text = pg_temp.get('v2') from public.documents where id::text = pg_temp.get('doc')));
select pg_temp.ok('a version''s content can''t be updated directly',
  pg_temp.err(format('update public.document_versions set file_name = %L where id = %L', 'other.pdf', pg_temp.get('v2'))) = '23514');
select pg_temp.put('arch', public.change_document_version(pg_temp.get('v2')::uuid, 'archive')::text);
select pg_temp.ok('archiving the working copy clears it',
  (select current_version_id is null from public.documents where id::text = pg_temp.get('doc')));
select pg_temp.ok('Undo of the archive reverts both steps, newest first',
  public.undo_actions(array(select x from jsonb_array_elements_text(pg_temp.get('arch')::jsonb->'action_ids') with ordinality t(x, n) order by n desc)::uuid[],
                      (pg_temp.get('arch')::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('after Undo the version is unarchived and the working copy again',
  (select archived_at is null from public.document_versions where id::text = pg_temp.get('v2'))
  and (select current_version_id::text = pg_temp.get('v2') from public.documents where id::text = pg_temp.get('doc')));
select pg_temp.put('dup', public.create_document('resume', 'ZZ Teaching resume', p_from_version_id => pg_temp.get('v2')::uuid)::text);
select pg_temp.ok('a duplicate shares the original''s file',
  (select source = 'duplicate' and file_path = (select file_path from public.document_versions where id::text = pg_temp.get('v2'))
   from public.document_versions where id::text = pg_temp.get('dup')::jsonb->'version'->>'id'));

-- ---- Linking -----------------------------------------------------------------------------------
select pg_temp.put('saved', public.add_application_reminder('ZZ Doc Library Co', 'Nurse', '2026-12-10')->'row'->>'id');
select pg_temp.put('link', public.link_document_version(pg_temp.get('saved')::uuid, pg_temp.get('v2')::uuid)->'row'->>'id');
select pg_temp.put('app', public.apply_application_reminder(pg_temp.get('saved')::uuid, '2026-12-11')->'row'->>'id');
select pg_temp.ok('after applying, the application lists the same link',
  (select array_agg(id::text) from public.list_opportunity_documents(pg_temp.get('app')::uuid)) = array[pg_temp.get('link')]);
select public.update_document(pg_temp.get('doc')::uuid, 'ZZ Renamed');
select public.set_document_working_copy(pg_temp.get('doc')::uuid, pg_temp.get('v1')::uuid);
select public.change_document_version(pg_temp.get('v2')::uuid, 'remove');
select pg_temp.ok('rename, a new working copy and removing the version leave the snapshot as linked',
  (select document_name = 'ZZ General resume' and version_label = 'v2' and version_id::text = pg_temp.get('v2')
   from public.list_opportunity_documents(pg_temp.get('app')::uuid)));
select pg_temp.ok('a link''s snapshot can''t be updated directly',
  pg_temp.err(format('update public.opportunity_documents set document_name = %L where id = %L', 'x', pg_temp.get('link'))) = '23514');
select pg_temp.ok('marking it submitted works',
  public.set_opportunity_document_use(pg_temp.get('link')::uuid, 'submitted')->'row'->>'use' = 'submitted');

-- ---- Another user ------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('b'), 'role', 'authenticated')::text, true);
select pg_temp.ok('another user sees no documents, versions or links',
  not exists (select 1 from public.documents where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.document_versions where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.opportunity_documents where user_id::text = pg_temp.get('a')));
select pg_temp.ok('another user can''t read the first user''s stored file',
  not exists (select 1 from storage.objects where bucket_id = 'documents' and name = pg_temp.get('p1')));
select pg_temp.ok('another user can''t upload into the first user''s folder',
  pg_temp.err(format('insert into storage.objects (bucket_id, name, metadata) values (''documents'', %L, ''{}'')',
                     pg_temp.get('a') || '/' || pg_temp.get('doc') || '/' || gen_random_uuid()::text)) = '42501');
select pg_temp.ok('another user''s writes find nothing',
  public.update_document(pg_temp.get('doc')::uuid, 'x')->>'status' = 'not_found'
  and public.change_document_version(pg_temp.get('v1')::uuid, 'remove')->>'status' = 'not_found'
  and public.unlink_opportunity_document(pg_temp.get('link')::uuid)->>'status' = 'not_found'
  and public.link_document_version(pg_temp.get('app')::uuid, pg_temp.get('v1')::uuid)->>'status' = 'not_found');
select pg_temp.ok('another user lists none of the first user''s links',
  not exists (select 1 from public.list_opportunity_documents(pg_temp.get('app')::uuid)));
select pg_temp.ok('another user can''t insert a version into someone else''s document',
  pg_temp.err(format('insert into public.document_versions (document_id, format, source, url) values (%L, ''link'', ''link'', ''https://x.com'')',
                     pg_temp.get('doc'))) is not null);
