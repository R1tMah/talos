-- Job attachments (20261208150000_job_attachments): files, notes and links on an application
-- or a to-apply item; rename, remove with Undo, the move when applying, the list and count
-- rules, and the purge of removed files. Objects are added straight to storage.objects (the
-- app uploads through Storage). A delete here runs as the Storage API's does: as the
-- signed-in user, under RLS, with storage.allow_delete_query set.
--
-- Assertions name this file's rows, never totals; nothing here commits.

-- Fails until the owner applies 20261212100000_user_storage: files now go under the user's own
-- folder, <user id>/<job id>/<file id>.

-- A fresh object under a job's folder, in the signed-in user's; returns its path. p_age backdates it (orphans count only after a day).
create function pg_temp.obj(p_folder text, p_mime text default 'application/pdf', p_size int default 1200,
                            p_age interval default '0'::interval) returns text
language plpgsql as $$
declare v_path text := (select auth.uid())::text || '/' || p_folder || '/' || gen_random_uuid()::text;
begin
  insert into storage.objects (bucket_id, name, metadata, created_at)
  values ('job-attachments', v_path, jsonb_build_object('size', p_size, 'mimetype', p_mime), now() - p_age);
  return v_path;
end $$;

create function pg_temp.del(p_name text) returns int
language plpgsql as $$
declare n int;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'job-attachments' and name = p_name;
  get diagnostics n = row_count;
  perform set_config('storage.allow_delete_query', '', true);
  return n;
end $$;

create function pg_temp.stored(p_name text) returns boolean
language sql as $$ select exists (select 1 from storage.objects where bucket_id = 'job-attachments' and name = p_name) $$;

create function pg_temp.listed_app(p_app text) returns text[]
language sql as $$ select coalesce(array_agg(id::text order by id), '{}') from public.list_job_attachments(p_app::uuid, null) $$;
create function pg_temp.listed_rem(p_rem text) returns text[]
language sql as $$ select coalesce(array_agg(id::text order by id), '{}') from public.list_job_attachments(null, p_rem::uuid) $$;

-- ---- Bucket ---------------------------------------------------------------------------------
-- storage.buckets isn't readable as the owner, so this check reads it as the connection's role.
reset role;
select pg_temp.ok('the bucket is private, 10 MB, without HTML or SVG',
  (select not public and file_size_limit = 10485760
          and 'image/heic' = any (allowed_mime_types) and 'application/vnd.apple.pages' = any (allowed_mime_types)
          and not ('text/html' = any (allowed_mime_types)) and not ('image/svg+xml' = any (allowed_mime_types))
   from storage.buckets where id = 'job-attachments'));
set local role authenticated;

-- ---- Files on an application ------------------------------------------------------------------
select pg_temp.put('app', (public.save_application('Zz Attach Co', 'Platform Engineer', '2099-11-01', 'Applied', null)::jsonb->'row'->>'id'));

select pg_temp.put('p1', pg_temp.obj(pg_temp.get('app')));
select pg_temp.put('r1', public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.get('p1'), 'Interview packet.pdf')::text);
select pg_temp.put('f1', pg_temp.get('r1')::jsonb->'row'->>'id');
select pg_temp.ok('a file attaches, labelled with its own name, size and type from Storage',
  pg_temp.get('r1')::jsonb->>'status' = 'saved'
  and (pg_temp.get('r1')::jsonb->>'action_id') is not null
  and (select label = 'Interview packet.pdf' and file_name = 'Interview packet.pdf' and file_bytes = 1200
              and file_type = 'application/pdf' and kind = 'file'
       from public.job_attachments where id = pg_temp.get('f1')::uuid));

select pg_temp.ok('a retry of the same path is saved again with no new action',
  (public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.get('p1'), 'Interview packet.pdf')->>'action_id') is null
  and public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.get('p1'), 'x')->>'status' = 'saved');

select pg_temp.put('heic', pg_temp.obj(pg_temp.get('app'), 'image/heic', 3000000));
select pg_temp.ok('a HEIC photo attaches; slashes and control characters leave its name',
  (public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.get('heic'), E'IMG/\t2041.HEIC')->'row'->>'file_name') = 'IMG2041.HEIC');

select pg_temp.ok('an HTML object is refused',
  public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.obj(pg_temp.get('app'), 'text/html'), 'x.html')->>'status' = 'invalid');
select pg_temp.ok('an object over 10 MB is refused',
  public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.obj(pg_temp.get('app'), 'application/pdf', 10485761), 'big.pdf')->>'status' = 'invalid');
select pg_temp.ok('a path outside the job''s folder is refused',
  public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.obj(gen_random_uuid()::text), 'x.pdf')->>'status' = 'invalid');
select pg_temp.ok('a path that was never uploaded is refused',
  public.attach_job_file(pg_temp.get('app')::uuid, null, auth.uid() || '/' || pg_temp.get('app') || '/' || gen_random_uuid()::text, 'x.pdf')->>'status' = 'invalid');
select pg_temp.ok('both ids, or neither, is refused',
  public.attach_job_file(null, null, pg_temp.get('p1'), 'x')->>'status' = 'invalid'
  and public.add_job_attachment(pg_temp.get('app')::uuid, gen_random_uuid(), 'note', 'x')->>'status' = 'invalid');
select pg_temp.ok('an unknown application is not_found',
  public.add_job_attachment(gen_random_uuid(), null, 'note', 'x')->>'status' = 'not_found');

-- ---- Notes and links -------------------------------------------------------------------------
select pg_temp.put('n1', public.add_job_attachment(pg_temp.get('app')::uuid, null, 'note', E'\n  Recruiter: Sam Lee  \nOnsite Tue 2pm')::text);
select pg_temp.ok('a note keeps its text exactly; its label is the first non-blank line',
  (pg_temp.get('n1')::jsonb->'row'->>'body') = E'\n  Recruiter: Sam Lee  \nOnsite Tue 2pm'
  and (pg_temp.get('n1')::jsonb->'row'->>'label') = 'Recruiter: Sam Lee');
select pg_temp.put('l1', public.add_job_attachment(pg_temp.get('app')::uuid, null, 'link', ' https://www.jobs.lever.co/acme/1?x=2 ')::text);
select pg_temp.ok('a link is trimmed and labelled with its host, without www.',
  (pg_temp.get('l1')::jsonb->'row'->>'url') = 'https://www.jobs.lever.co/acme/1?x=2'
  and (pg_temp.get('l1')::jsonb->'row'->>'label') = 'jobs.lever.co');
select pg_temp.ok('a given label wins',
  (public.add_job_attachment(pg_temp.get('app')::uuid, null, 'link', 'https://a.example/x', 'Posting')->'row'->>'label') = 'Posting');
select pg_temp.ok('a link that isn''t http(s) is refused',
  public.add_job_attachment(pg_temp.get('app')::uuid, null, 'link', 'javascript:alert(1)')->>'status' = 'invalid'
  and public.add_job_attachment(pg_temp.get('app')::uuid, null, 'link', 'https://a.com/x y')->>'status' = 'invalid');
select pg_temp.ok('an empty note is refused',
  public.add_job_attachment(pg_temp.get('app')::uuid, null, 'note', E'  \n ')->>'status' = 'invalid');
select pg_temp.ok('a file can''t be added through add_job_attachment',
  public.add_job_attachment(pg_temp.get('app')::uuid, null, 'file', 'x')->>'status' = 'invalid');

-- ---- Rename and edit, with Undo -------------------------------------------------------------------
select pg_temp.put('u1', public.update_job_attachment(pg_temp.get('f1')::uuid, '  Onsite packet  ')::text);
select pg_temp.ok('rename trims and logs an action',
  (select label = 'Onsite packet' from public.job_attachments where id = pg_temp.get('f1')::uuid)
  and (pg_temp.get('u1')::jsonb->>'action_id') is not null);
select pg_temp.ok('the same name again is a no-op',
  (public.update_job_attachment(pg_temp.get('f1')::uuid, 'Onsite packet')->>'action_id') is null);
select pg_temp.ok('a blank name is refused',
  public.update_job_attachment(pg_temp.get('f1')::uuid, '  ')->>'status' = 'invalid');
select pg_temp.ok('a file''s contents can''t be edited',
  public.update_job_attachment(pg_temp.get('f1')::uuid, null, 'text')->>'status' = 'invalid');
select public.undo_action((pg_temp.get('u1')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo of a rename brings the old name back',
  (select label = 'Interview packet.pdf' from public.job_attachments where id = pg_temp.get('f1')::uuid));

select pg_temp.put('n1id', pg_temp.get('n1')::jsonb->'row'->>'id');
select public.update_job_attachment(pg_temp.get('n1id')::uuid, null, 'New text');
select pg_temp.ok('a note''s text can be changed, its label kept',
  (select body = 'New text' and label = 'Recruiter: Sam Lee' from public.job_attachments where id = pg_temp.get('n1id')::uuid));
select pg_temp.ok('a note can''t be edited down to blank lines',
  public.update_job_attachment(pg_temp.get('n1id')::uuid, null, E'\n\t\n')->>'status' = 'invalid');
select pg_temp.ok('a link''s address must stay a link',
  public.update_job_attachment((pg_temp.get('l1')::jsonb->'row'->>'id')::uuid, null, 'nope')->>'status' = 'invalid');

-- ---- Remove and Undo ---------------------------------------------------------------------------
select pg_temp.put('rm1', public.remove_job_attachment(pg_temp.get('f1')::uuid)::text);
select pg_temp.ok('remove soft-deletes and keeps the file',
  (select deleted_at is not null from public.job_attachments where id = pg_temp.get('f1')::uuid)
  and pg_temp.stored(pg_temp.get('p1'))
  and not (pg_temp.get('f1') = any (pg_temp.listed_app(pg_temp.get('app')))));
select pg_temp.ok('the path state says removed',
  public.job_attachment_path_state(pg_temp.get('p1')) = 'removed'
  and public.job_attachment_path_state('nope') = 'none');
select pg_temp.ok('a removed file can''t be deleted from Storage', pg_temp.del(pg_temp.get('p1')) = 0);
select public.undo_action((pg_temp.get('rm1')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo of a remove lists it again',
  pg_temp.get('f1') = any (pg_temp.listed_app(pg_temp.get('app'))));
select pg_temp.ok('a live file can''t be deleted from Storage', pg_temp.del(pg_temp.get('p1')) = 0);
select pg_temp.ok('the count for the application covers its live items',
  (public.job_attachment_counts()->'applications'->>pg_temp.get('app'))::int
  = cardinality(pg_temp.listed_app(pg_temp.get('app'))));

-- ---- To-apply items and applying ------------------------------------------------------------------
select pg_temp.put('rem', (public.add_application_reminder('Zz Attach Planned Co', 'ML Engineer', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('rp', pg_temp.obj(pg_temp.get('rem')));
select pg_temp.put('rf', public.attach_job_file(null, pg_temp.get('rem')::uuid, pg_temp.get('rp'), 'packet.pdf')::jsonb->'row'->>'id');
select pg_temp.put('rn', public.add_job_attachment(null, pg_temp.get('rem')::uuid, 'note', 'Referral from Ana')::jsonb->'row'->>'id');
select pg_temp.put('rgone', public.add_job_attachment(null, pg_temp.get('rem')::uuid, 'note', 'Old note')::jsonb->'row'->>'id');
select public.remove_job_attachment(pg_temp.get('rgone')::uuid);
select pg_temp.ok('a to-apply item lists its own and counts them',
  pg_temp.listed_rem(pg_temp.get('rem')) @> array[pg_temp.get('rf'), pg_temp.get('rn')]
  and (public.job_attachment_counts()->'reminders'->>pg_temp.get('rem'))::int = 2);

select pg_temp.put('applied', public.apply_application_reminder(pg_temp.get('rem')::uuid, '2099-11-02', null)::text);
select pg_temp.put('newapp', pg_temp.get('applied')::jsonb->'row'->>'id');
select pg_temp.ok('applying moves every attachment (removed ones too) onto the application',
  (select bool_and(application_id = pg_temp.get('newapp')::uuid and reminder_id is null)
   from public.job_attachments where id in (pg_temp.get('rf')::uuid, pg_temp.get('rn')::uuid, pg_temp.get('rgone')::uuid)));
select pg_temp.ok('each move is logged as an apply action',
  (select count(*) from public.actions where tool = 'apply' and table_name = 'job_attachments'
     and row_id in (pg_temp.get('rf')::uuid, pg_temp.get('rn')::uuid, pg_temp.get('rgone')::uuid)) = 3);
select pg_temp.ok('the file keeps its path in the reminder''s folder',
  (select file_path = pg_temp.get('rp') from public.job_attachments where id = pg_temp.get('rf')::uuid));
select pg_temp.ok('the application lists and counts them; the closed reminder is not counted',
  pg_temp.listed_app(pg_temp.get('newapp')) @> array[pg_temp.get('rf'), pg_temp.get('rn')]
  and (public.job_attachment_counts()->'applications'->>pg_temp.get('newapp'))::int = 2
  and not (public.job_attachment_counts()->'reminders' ? pg_temp.get('rem')));
select pg_temp.ok('a closed reminder takes no new attachments',
  public.add_job_attachment(null, pg_temp.get('rem')::uuid, 'note', 'late')->>'status' = 'invalid');

-- Undo of the application: the reminder opens again and still lists them through its link.
select public.undo_action((pg_temp.get('applied')::jsonb->>'action_id')::uuid);
select pg_temp.ok('after Undo of the application, the reopened to-apply item lists and counts them',
  pg_temp.listed_rem(pg_temp.get('rem')) @> array[pg_temp.get('rf'), pg_temp.get('rn')]
  and (public.job_attachment_counts()->'reminders'->>pg_temp.get('rem'))::int = 2);
select pg_temp.put('applied2', public.apply_application_reminder(pg_temp.get('rem')::uuid, '2099-11-03', null)::text);
select pg_temp.ok('applying again moves them onto the new application',
  pg_temp.listed_app(pg_temp.get('applied2')::jsonb->'row'->>'id') @> array[pg_temp.get('rf'), pg_temp.get('rn')]);

-- Resume files still move as before (the trigger was redefined).
select pg_temp.put('rem2', (public.add_application_reminder('Zz Attach Resume Co', 'SWE', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('rpdf', auth.uid() || '/' || pg_temp.get('rem2') || '/' || gen_random_uuid()::text || '.pdf');
insert into storage.objects (bucket_id, name, metadata)
values ('resumes', pg_temp.get('rpdf'), jsonb_build_object('size', 1200, 'mimetype', 'application/pdf'));
select pg_temp.put('rres', public.attach_resume_pdf(null, pg_temp.get('rem2')::uuid, pg_temp.get('rpdf'))::jsonb->'row'->>'id');
select pg_temp.put('applied3', public.apply_application_reminder(pg_temp.get('rem2')::uuid, '2099-11-02', null)::text);
select pg_temp.ok('resume files still move on apply',
  (select application_id = (pg_temp.get('applied3')::jsonb->'row'->>'id')::uuid
   from public.application_resumes where id = pg_temp.get('rres')::uuid));

-- ---- Purge -----------------------------------------------------------------------------------------
select pg_temp.put('gp', pg_temp.obj(pg_temp.get('app')));
select pg_temp.put('gone', public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.get('gp'), 'gone.pdf')::jsonb->'row'->>'id');
select pg_temp.put('rmg', public.remove_job_attachment(pg_temp.get('gone')::uuid)::text);
select pg_temp.put('orphan', pg_temp.obj(pg_temp.get('app'), 'application/pdf', 1200, '2 days'));
select pg_temp.put('young', pg_temp.obj(pg_temp.get('app')));
select pg_temp.put('st', public.job_attachment_purge_status()::text);
select pg_temp.ok('status lists the removed file row with its version, and the old orphan only',
  exists (select 1 from jsonb_array_elements(pg_temp.get('st')::jsonb->'rows') x where x->>'id' = pg_temp.get('gone'))
  and pg_temp.get('st')::jsonb->'orphan_paths' ? pg_temp.get('orphan')
  and not (pg_temp.get('st')::jsonb->'orphan_paths' ? pg_temp.get('young')));
select pg_temp.ok('a removed note is not offered (it has no file)',
  not exists (select 1 from jsonb_array_elements(pg_temp.get('st')::jsonb->'rows') x where x->>'id' = pg_temp.get('rgone')));

select pg_temp.put('mine', (select jsonb_agg(x)::text from jsonb_array_elements(pg_temp.get('st')::jsonb->'rows') x where x->>'id' = pg_temp.get('gone')));
select pg_temp.put('bp', public.begin_job_attachment_purge(pg_temp.get('mine')::jsonb, array[pg_temp.get('orphan')])::text);
select pg_temp.ok('the purge marks the row and releases its file and the orphan',
  pg_temp.get('bp')::jsonb->>'status' = 'saved'
  and (select file_purged_at is not null from public.job_attachments where id = pg_temp.get('gone')::uuid)
  and pg_temp.get('bp')::jsonb->'paths' ? pg_temp.get('gp')
  and pg_temp.get('bp')::jsonb->'paths' ? pg_temp.get('orphan'));
select pg_temp.ok('Storage may now delete the purged file and the old orphan, not a young upload',
  pg_temp.del(pg_temp.get('gp')) = 1 and pg_temp.del(pg_temp.get('orphan')) = 1 and pg_temp.del(pg_temp.get('young')) = 0);
select pg_temp.ok('Undo of the remove can''t bring a purged row back',
  public.undo_action((pg_temp.get('rmg')::jsonb->>'action_id')::uuid)->>'status' = 'conflict');
select pg_temp.ok('a direct write that un-purges is refused',
  pg_temp.err(format('update public.job_attachments set file_purged_at = null, deleted_at = null where id = %L', pg_temp.get('gone'))) = '23514');

-- A row restored after the confirm step (its version moved) is skipped.
select pg_temp.put('gp2', pg_temp.obj(pg_temp.get('app')));
select pg_temp.put('g2', public.attach_job_file(pg_temp.get('app')::uuid, null, pg_temp.get('gp2'), 'b.pdf')::jsonb->'row'->>'id');
select pg_temp.put('rmg2', public.remove_job_attachment(pg_temp.get('g2')::uuid)::text);
select pg_temp.put('st2', (select jsonb_agg(x)::text from jsonb_array_elements(public.job_attachment_purge_status()->'rows') x where x->>'id' = pg_temp.get('g2')));
select public.undo_action((pg_temp.get('rmg2')::jsonb->>'action_id')::uuid);
select pg_temp.ok('a row restored since the confirm step is skipped, not purged',
  (public.begin_job_attachment_purge(pg_temp.get('st2')::jsonb, '{}')->>'skipped')::int >= 1
  and (select file_purged_at is null and deleted_at is null from public.job_attachments where id = pg_temp.get('g2')::uuid));

-- ---- Access --------------------------------------------------------------------------------------
select pg_temp.ok('anon can''t run the write functions',
  (select not has_function_privilege('anon', 'public.add_job_attachment(uuid, uuid, text, text, text, text)', 'execute'))
  and (select not has_function_privilege('anon', 'public.attach_job_file(uuid, uuid, text, text, text, text)', 'execute')));
select pg_temp.ok('nobody may delete rows',
  not has_table_privilege('authenticated', 'public.job_attachments', 'delete')
  and not has_table_privilege('anon', 'public.job_attachments', 'select'));
select pg_temp.ok('job_attachments is undoable', public.undoable_table('job_attachments') and public.undoable_table('application_resumes'));
