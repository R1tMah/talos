-- Resume Studio, slice 1 (20261126100000_resume_slice1): job descriptions, resume PDF rows,
-- base resumes, the prompt setting and job-description search. Spec tests J1-J5, F1-F7,
-- P1-P7, S1-S4, X59-X64, D65 (PDF names) and D67 (resume files on to-apply items), the
-- parts the database decides.

-- ---- Job description (J) ----------------------------------------------------------------

select pg_temp.put('app', (public.save_application('Zz Resume Co', 'Platform Engineer', '2099-11-01', 'Applied', null)::jsonb->'row'->>'id'));

-- #J1 Saved exactly as typed: line breaks, emoji and trailing spaces.
select pg_temp.put('jd1', E'We run Quokkaflux on Kubernetes.\n\n  - Go, C++ & <Rust>  \n🚀 Ship it.   ');
select pg_temp.put('r1', public.set_job_description(pg_temp.get('app')::uuid, pg_temp.get('jd1'))::text);
select pg_temp.ok('#J1 a job description saves exactly as typed',
  (select job_description = pg_temp.get('jd1') from public.applications where id = pg_temp.get('app')::uuid));
select pg_temp.ok('#J1 saving logs an actions row',
  (pg_temp.get('r1')::jsonb->>'action_id') is not null);
select pg_temp.ok('#J3 saving sets job_description_updated_at',
  (select job_description_updated_at is not null from public.applications where id = pg_temp.get('app')::uuid));

select pg_temp.ok('the same text again is a no-op (no actions row)',
  (public.set_job_description(pg_temp.get('app')::uuid, pg_temp.get('jd1'))::jsonb->>'action_id') is null);

-- #J3 Editing later, then Undo restores the previous text.
select pg_temp.put('r2', public.set_job_description(pg_temp.get('app')::uuid, 'Edited text')::text);
select public.undo_action((pg_temp.get('r2')::jsonb->>'action_id')::uuid);
select pg_temp.ok('#J3 Undo restores the previous job description',
  (select job_description = pg_temp.get('jd1') from public.applications where id = pg_temp.get('app')::uuid));

-- #J5 Clearing sets it to empty, with Undo.
select pg_temp.put('r3', public.set_job_description(pg_temp.get('app')::uuid, '')::text);
select pg_temp.ok('#J5 clearing stores an empty text',
  (select job_description = '' from public.applications where id = pg_temp.get('app')::uuid));
select public.undo_action((pg_temp.get('r3')::jsonb->>'action_id')::uuid);
select pg_temp.ok('#J5 Undo brings the cleared text back',
  (select job_description = pg_temp.get('jd1') from public.applications where id = pg_temp.get('app')::uuid));

select pg_temp.ok('null is refused, not stored',
  public.set_job_description(pg_temp.get('app')::uuid, null)::jsonb->>'status' = 'invalid');

-- #J4 On a "to apply" item, and carried onto the application when it's applied.
select pg_temp.put('rem', (public.add_application_reminder('Zz Planned Co', 'ML Engineer', '2099-11-01')::jsonb->'row'->>'id'));
select public.set_reminder_job_description(pg_temp.get('rem')::uuid, E'Planned posting\nwith PyTorch');
select pg_temp.ok('#J4 a to-apply item keeps its job description',
  (select job_description = E'Planned posting\nwith PyTorch' from public.application_reminders where id = pg_temp.get('rem')::uuid));
select pg_temp.put('applied', public.apply_application_reminder(pg_temp.get('rem')::uuid, '2099-11-02', null)::text);
select pg_temp.ok('#J4 marking it applied carries the job description onto the application',
  (pg_temp.get('applied')::jsonb->'row'->>'job_description') = E'Planned posting\nwith PyTorch'
  and (select job_description from public.applications where id = (pg_temp.get('applied')::jsonb->'row'->>'id')::uuid) = E'Planned posting\nwith PyTorch');
select pg_temp.ok('an applied reminder''s job description can''t be edited (the application holds it)',
  public.set_reminder_job_description(pg_temp.get('rem')::uuid, 'stale edit')::jsonb->>'status' = 'invalid');
select pg_temp.ok('#J4 Undo of that application still works (the logged row has the job description)',
  public.undo_action((pg_temp.get('applied')::jsonb->>'action_id')::uuid)->>'status' = 'done');

-- Added from the Applications tab with a matching open reminder: carried as well.
select pg_temp.put('rem2', (public.add_application_reminder('Zz Carry Co', 'SWE', '2099-11-01')::jsonb->'row'->>'id'));
select public.set_reminder_job_description(pg_temp.get('rem2')::uuid, 'Carry me');
select pg_temp.ok('an application added any way takes the matching reminder''s job description',
  (public.save_application('Zz Carry Co', 'SWE', '2099-11-02', 'Applied', null)::jsonb->'row'->>'job_description') = 'Carry me');

-- Two open reminders at one company and neither position matches: nothing is guessed.
select pg_temp.put('rem3', (public.add_application_reminder('Zz Two Jd Co', 'Data', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('rem4', (public.add_application_reminder('Zz Two Jd Co', 'Infra', '2099-11-01')::jsonb->'row'->>'id'));
select public.set_reminder_job_description(pg_temp.get('rem3')::uuid, 'Data JD');
select pg_temp.ok('with two reminders and no matching position, no job description is carried',
  (public.save_application('Zz Two Jd Co', 'Backend', '2099-11-02', 'Applied', null)::jsonb->'row'->>'job_description') is null);

-- Two open reminders for one company and role (the first was applied, a second planned,
-- then the first application undone): Mark applied on each carries its own posting.
select pg_temp.put('remA', (public.add_application_reminder('Zz Twin Co', 'SWE', '2099-11-01')::jsonb->'row'->>'id'));
select public.set_reminder_job_description(pg_temp.get('remA')::uuid, 'Posting one');
select pg_temp.put('apA', public.apply_application_reminder(pg_temp.get('remA')::uuid, '2099-11-02', null)::text);
select pg_temp.put('remB', (public.add_application_reminder('Zz Twin Co', 'SWE', '2099-11-03')::jsonb->'row'->>'id'));
select public.set_reminder_job_description(pg_temp.get('remB')::uuid, 'Posting two');
-- (Newer in real use; one test transaction gives both the same now().)
update public.application_reminders set created_at = created_at + interval '1 minute' where id = pg_temp.get('remB')::uuid;
select public.undo_action((pg_temp.get('apA')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Mark applied on the older of two matching reminders carries its own job description',
  (public.apply_application_reminder(pg_temp.get('remA')::uuid, '2099-11-04', null)->'row'->>'job_description') = 'Posting one');
select pg_temp.ok('the setting naming the reminder is cleared after the insert',
  coalesce(current_setting('talos.applying_reminder', true), '') = '');

-- #J5 Deleting the application soft-deletes it with its text.
select pg_temp.put('gone', (public.save_application('Zz Gone Co', 'SWE', '2099-11-03', 'Applied', null)::jsonb->'row'->>'id'));
select public.set_job_description(pg_temp.get('gone')::uuid, 'Quokkaflux at a deleted company');
select public.delete_application(pg_temp.get('gone')::uuid);
select pg_temp.ok('#J5 a deleted application keeps its text, soft-deleted',
  (select deleted_at is not null and job_description like 'Quokkaflux%' from public.applications where id = pg_temp.get('gone')::uuid));
select pg_temp.ok('a deleted application''s job description can''t be set',
  public.set_job_description(pg_temp.get('gone')::uuid, 'x')::jsonb->>'status' = 'not_found');

-- ---- Search (S) ---------------------------------------------------------------------------

select pg_temp.put('newer', (public.save_application('Zz Newer Co', 'SRE', '2099-11-05', 'Applied', null)::jsonb->'row'->>'id'));
select public.set_job_description(pg_temp.get('newer')::uuid, E'Operate Quokkaflux clusters; on-call & <pager> duty.');
select public.save_application('Zz Empty Co', 'SRE', '2099-11-06', 'Applied', null);  -- no job description

select pg_temp.put('s', public.search_job_descriptions('quokkaflux')::text);
select pg_temp.ok('#S1 a keyword finds the applications that mention it, newest first',
  (select array_agg(x->>'company' order by ord) from jsonb_array_elements(pg_temp.get('s')::jsonb->'results') with ordinality t(x, ord))
  = array['Zz Newer Co', 'Zz Resume Co'],
  pg_temp.get('s'));
select pg_temp.ok('#S1 the term is marked in the snippet with the plain marker characters',
  (pg_temp.get('s')::jsonb->'results'->0->>'snippet') like '%' || chr(57344) || 'Quokkaflux' || chr(57345) || '%');
select pg_temp.ok('#S2 the count is the number of matches out of all live applications',
  (pg_temp.get('s')::jsonb->>'matches')::int = 2
  and (pg_temp.get('s')::jsonb->>'total')::int = (select count(*) from public.applications where deleted_at is null));
select pg_temp.ok('#S4 soft-deleted applications and ones with no job description never appear',
  not exists (select 1 from jsonb_array_elements(pg_temp.get('s')::jsonb->'results') x
              where x->>'company' in ('Zz Gone Co', 'Zz Empty Co')));
select pg_temp.ok('#S5 a snippet''s < and & come back as plain text (no HTML escaping or tags)',
  (pg_temp.get('s')::jsonb->'results'->0->>'snippet') like '%&%'
  and (pg_temp.get('s')::jsonb->'results'->0->>'snippet') not like '%&amp;%'
  and (pg_temp.get('s')::jsonb->'results'->0->>'snippet') not like '%<b>%');

select pg_temp.ok('#S3 "C++" matches through the substring fallback',
  (select bool_or(x->>'company' = 'Zz Resume Co') from jsonb_array_elements(public.search_job_descriptions('C++', true)->'results') x));
select pg_temp.ok('#S3 the substring match is case-insensitive and marks the hit as typed in the text',
  (select bool_or(x->>'snippet' like '%' || chr(57344) || 'Rust' || chr(57345) || '%')
     from jsonb_array_elements(public.search_job_descriptions('rUST', true)->'results') x));
select pg_temp.ok('#S4 the fallback skips deleted applications too',
  not exists (select 1 from jsonb_array_elements(public.search_job_descriptions('Quokkaflux at a deleted', true)->'results') x));

-- A job description can't fake a highlight: marker characters in the text are removed.
select public.set_job_description(pg_temp.get('newer')::uuid, 'Fake ' || chr(57344) || 'mark' || chr(57345) || ' and Quokkaflux');
select pg_temp.ok('marker characters inside a job description are stripped from snippets',
  (select bool_and(x->>'snippet' not like '%' || chr(57344) || 'mark%')
     from jsonb_array_elements(public.search_job_descriptions('quokkaflux')->'results') x));

select pg_temp.put('app_b2', (public.save_application('Zz Bracket Co', 'Java', '2099-11-05', 'Applied', null)::jsonb->'row'->>'id'));
select public.set_job_description(pg_temp.get('newer')::uuid, 'Quokkaflux & List<T> generics, a < b > c');
select pg_temp.ok('#S5 tag-like text survives in snippets (List<T> keeps its <T>)',
  (select bool_or(x->>'snippet' like '%List<T>%')
     from jsonb_array_elements(public.search_job_descriptions('quokkaflux')->'results') x));

select public.set_job_description(pg_temp.get('app_b2')::uuid, 'Uses List<CompletableFuture> heavily');
select pg_temp.ok('#S1 a word inside <...> is found by keyword search',
  (select bool_or(x->>'company' = 'Zz Bracket Co') from jsonb_array_elements(public.search_job_descriptions('CompletableFuture')->'results') x));

select pg_temp.ok('an empty search returns nothing',
  (public.search_job_descriptions('   ')->>'matches')::int = 0);

-- ---- Resume files (F) ------------------------------------------------------------------------
-- Objects are added straight to storage.objects here (the app uploads through Storage).

-- Fails until the owner applies 20261212100000_user_storage: files now go under the user's own
-- folder. A fresh object under a folder ('<user id>/<application or reminder id>/<uuid>.pdf');
-- returns its path.
create function pg_temp.pdf(p_folder text, p_size bigint default 184000, p_mime text default 'application/pdf') returns text
language plpgsql as $$
declare v_path text := (select auth.uid())::text || '/' || p_folder || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('resumes', v_path, jsonb_build_object('size', p_size, 'mimetype', p_mime));
  return v_path;
end $$;

-- The name a file attached today gets, built here by hand (not with resume_pdf_name).
create function pg_temp.today_name(p_slug text, p_suffix text default '') returns text
language sql as $$
  select 'ritvik_mahapatra_resume_' || to_char(public.owner_today(), 'MM_DD_YYYY') || '_' || p_slug || p_suffix || '.pdf'
$$;

select pg_temp.put('path', pg_temp.pdf(pg_temp.get('app')));

select pg_temp.put('f1', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.get('path'))::text);
select pg_temp.ok('#F1 attaching a PDF records its name, size and date',
  (select pdf_name = pg_temp.today_name('zz_resume_co') and pdf_bytes = 184000 and created_at is not null
          and application_id = pg_temp.get('app')::uuid and reminder_id is null
     from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('f1'));
select pg_temp.ok('#F7 a PDF attached with no .tex is a valid row with a null tex',
  (select tex is null and tex_hash is null and pdf_path = pg_temp.get('path')
     from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('a retry of the same attach (lost response) reports saved without a second row or action',
  (select r->>'status' = 'saved' and r->>'action_id' is null and r->'row'->>'id' = pg_temp.get('f1')::jsonb->'row'->>'id'
     from (select public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.get('path'))::jsonb as r) x)
  and (select count(*) from public.application_resumes where pdf_path = pg_temp.get('path')) = 1);

-- #F2 Refusals the database makes (the app also checks %PDF before uploading).
select pg_temp.ok('#F2 a file over 5 MB is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.pdf(pg_temp.get('app'), 5242881))::jsonb->>'status' = 'invalid');
select pg_temp.ok('#F2 a file stored as anything but application/pdf is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.pdf(pg_temp.get('app'), 120, 'text/plain'))::jsonb->>'status' = 'invalid');

select pg_temp.ok('a path that was never uploaded is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, null, auth.uid() || '/' || pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf')::jsonb->>'status' = 'invalid');
select pg_temp.ok('a path in another application''s folder is refused',
  public.attach_resume_pdf(pg_temp.get('newer')::uuid, null, pg_temp.get('path'))::jsonb->>'status' = 'invalid');
select pg_temp.ok('a path made from the file''s own name is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, null, auth.uid() || '/' || pg_temp.get('app') || '/Ramp resume.pdf')::jsonb->>'status' = 'invalid');
select pg_temp.ok('Storage refuses an object name outside <user id>/<id>/<uuid>.pdf',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
                     auth.uid() || '/' || pg_temp.get('app') || '/../../evil.pdf')) = '42501');
select pg_temp.ok('Storage refuses a new file at the old <id>/<uuid>.pdf, outside the user''s folder',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
                     pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf')) = '42501');
select pg_temp.ok('both an application and a to-apply item, or neither, is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('app')::uuid, pg_temp.get('path'))::jsonb->>'status' = 'invalid'
  and public.attach_resume_pdf(null, null, pg_temp.get('path'))::jsonb->>'status' = 'invalid');
select pg_temp.ok('a deleted application takes no file',
  public.attach_resume_pdf(pg_temp.get('gone')::uuid, null, pg_temp.pdf(pg_temp.get('gone')))::jsonb->>'status' = 'not_found');

-- #F5 Remove soft-deletes the row and keeps the file; Undo restores it.
select pg_temp.put('rm', public.remove_resume_file((pg_temp.get('f1')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.ok('#F5 remove soft-deletes the row',
  (select deleted_at is not null from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#F5 the file stays in the bucket',
  exists (select 1 from storage.objects where bucket_id = 'resumes' and name = pg_temp.get('path')));
select public.undo_action((pg_temp.get('rm')::jsonb->>'action_id')::uuid);
select pg_temp.ok('#F5 Undo restores it',
  (select deleted_at is null from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid));

select pg_temp.ok('a row needs a .tex or a PDF (has_content)',
  pg_temp.err(format($$insert into public.application_resumes (application_id) values (%L)$$, pg_temp.get('app'))) = '23514');

-- #F4 The bucket is private: no public URL.
-- storage.buckets isn't readable as the owner, so this check reads it as the connection's role.
reset role;
select pg_temp.ok('#F4 the resumes bucket is private, 5 MB, PDF only',
  (select not public and file_size_limit = 5242880 and allowed_mime_types = array['application/pdf'] from storage.buckets where id = 'resumes'));
set local role authenticated;

-- ---- PDF names (D65) -------------------------------------------------------------------------

select pg_temp.ok('#D65 Ramp on November 25, 2026',
  public.resume_pdf_name('Ramp', '2026-11-25') = 'ritvik_mahapatra_resume_11_25_2026_ramp.pdf');
select pg_temp.ok('#D65 March 4 is 03_04',
  public.resume_pdf_name('Ramp', '2027-03-04') = 'ritvik_mahapatra_resume_03_04_2027_ramp.pdf');
select pg_temp.ok('#D65 Booz Allen Hamilton and AT&T',
  public.resume_pdf_slug('Booz Allen Hamilton') = 'booz_allen_hamilton' and public.resume_pdf_slug('AT&T') = 'at_t');
select pg_temp.ok('runs of punctuation become one underscore, trimmed at both ends',
  public.resume_pdf_slug('  --Jane Street, LLC.  ') = 'jane_street_llc' and public.resume_pdf_slug('O''Reilly & Sons') = 'o_reilly_sons');
select pg_temp.ok('accents are dropped as lib/resume.ts drops them',
  public.resume_pdf_slug('Société Générale') = 'societe_generale');
select pg_temp.ok('#D65 a company with no letters or digits is "company"',
  public.resume_pdf_slug('&&& !!') = 'company' and public.resume_pdf_slug('') = 'company' and public.resume_pdf_slug(null) = 'company'
  and public.resume_pdf_slug('株式会社') = 'company');
select pg_temp.ok('a long company is cut to 60 characters with no trailing underscore',
  public.resume_pdf_slug(repeat('a', 59) || ' b') = repeat('a', 59) and length(public.resume_pdf_slug(repeat('x', 80))) = 60);
select pg_temp.ok('#D65 the n-th name has _n',
  public.resume_pdf_name('Ramp', '2026-11-25', 2) = 'ritvik_mahapatra_resume_11_25_2026_ramp_2.pdf');

-- Same company, same day: _2, then _3 even after the _2 file is removed, and the count runs
-- across applications to that company.
select pg_temp.put('n2', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.pdf(pg_temp.get('app')))::text);
select pg_temp.ok('#D65 a second file for the same company that day gets _2',
  (pg_temp.get('n2')::jsonb->'row'->>'pdf_name') = pg_temp.today_name('zz_resume_co', '_2'), pg_temp.get('n2'));
select public.remove_resume_file((pg_temp.get('n2')::jsonb->'row'->>'id')::uuid);
select pg_temp.put('n3', public.attach_resume_pdf(pg_temp.get('app')::uuid, null, pg_temp.pdf(pg_temp.get('app')))::text);
select pg_temp.ok('#D65 a removed file still counts, so names never repeat (_3)',
  (pg_temp.get('n3')::jsonb->'row'->>'pdf_name') = pg_temp.today_name('zz_resume_co', '_3'), pg_temp.get('n3'));
select pg_temp.put('app_b', (public.save_application('ZZ  Resume-Co', 'Another role', '2099-11-04', 'Applied', null)::jsonb->'row'->>'id'));
select pg_temp.ok('#D65 another application to the same company (same slug) continues the count (_4)',
  (public.attach_resume_pdf(pg_temp.get('app_b')::uuid, null, pg_temp.pdf(pg_temp.get('app_b')))->'row'->>'pdf_name')
  = pg_temp.today_name('zz_resume_co', '_4'));
select pg_temp.ok('#D65 a different company that day starts with no suffix',
  (public.attach_resume_pdf(pg_temp.get('newer')::uuid, null, pg_temp.pdf(pg_temp.get('newer')))->'row'->>'pdf_name')
  = pg_temp.today_name('zz_newer_co'));
select pg_temp.ok('the path never carries the name',
  not exists (select 1 from public.application_resumes where pdf_path like '%ritvik%' or pdf_path like '%zz_%'));
select pg_temp.ok('a name can''t be stored twice',
  pg_temp.err(format($$insert into public.application_resumes (application_id, pdf_path, pdf_name) values (%L, %L, %L)$$,
    pg_temp.get('app'), pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf', pg_temp.today_name('zz_resume_co'))) = '23505');

-- (Each Undo below runs in its own statement: a check in the same statement can't see its write.)
select pg_temp.put('u1', public.undo_action((pg_temp.get('f1')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('Undo of an attach soft-deletes the row',
  pg_temp.get('u1')::jsonb->>'status' = 'done'
  and (select deleted_at is not null from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('u1'));

-- ---- Resume files on to-apply items (D67) ------------------------------------------------------

select pg_temp.put('rem5', (public.add_application_reminder('Zz Resume Plan Co', 'Backend', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('p1', pg_temp.pdf(pg_temp.get('rem5')));
select pg_temp.put('r5a', public.attach_resume_pdf(null, pg_temp.get('rem5')::uuid, pg_temp.get('p1'))::text);
select pg_temp.ok('#D67 a to-apply item takes a PDF, named from its company',
  (select reminder_id = pg_temp.get('rem5')::uuid and application_id is null and pdf_name = pg_temp.today_name('zz_resume_plan_co')
     from public.application_resumes where id = (pg_temp.get('r5a')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('r5a'));
select pg_temp.ok('#D67 the attach logs an actions row',
  (pg_temp.get('r5a')::jsonb->>'action_id') is not null);
select pg_temp.ok('a to-apply item''s file must be in its own folder',
  public.attach_resume_pdf(null, pg_temp.get('rem5')::uuid, pg_temp.pdf(pg_temp.get('app')))::jsonb->>'status' = 'invalid');
select pg_temp.ok('an application''s id is not a to-apply item',
  public.attach_resume_pdf(null, pg_temp.get('app')::uuid, pg_temp.pdf(pg_temp.get('app')))::jsonb->>'status' = 'not_found');
select pg_temp.ok('a row can''t belong to both an application and a to-apply item',
  pg_temp.err(format($$insert into public.application_resumes (application_id, reminder_id, pdf_path) values (%L, %L, %L)$$,
    pg_temp.get('app'), pg_temp.get('rem5'), pg_temp.get('rem5') || '/' || gen_random_uuid()::text || '.pdf')) = '23514');
select pg_temp.ok('a row needs one of the two',
  pg_temp.err(format($$insert into public.application_resumes (pdf_path) values (%L)$$,
    pg_temp.get('rem5') || '/' || gen_random_uuid()::text || '.pdf')) = '23514');

-- #D67 Remove and Undo work on a to-apply item's file.
select pg_temp.put('r5rm', public.remove_resume_file((pg_temp.get('r5a')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.put('u2', public.undo_action((pg_temp.get('r5rm')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('#D67 remove on a to-apply item, then Undo, brings it back',
  pg_temp.get('u2')::jsonb->>'status' = 'done'
  and (select deleted_at is null from public.application_resumes where id = (pg_temp.get('r5a')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('u2'));

-- A second file, removed before applying: it stays behind, removed.
select pg_temp.put('r5b', public.attach_resume_pdf(null, pg_temp.get('rem5')::uuid, pg_temp.pdf(pg_temp.get('rem5')))::text);
select pg_temp.ok('#D65 the second file that day for the planned company gets _2',
  (pg_temp.get('r5b')::jsonb->'row'->>'pdf_name') = pg_temp.today_name('zz_resume_plan_co', '_2'));
select public.remove_resume_file((pg_temp.get('r5b')::jsonb->'row'->>'id')::uuid);

-- #D67 Applying moves the live files onto the application.
select pg_temp.put('ap1', public.apply_application_reminder(pg_temp.get('rem5')::uuid, '2099-11-02', null)::text);
select pg_temp.put('app1', pg_temp.get('ap1')::jsonb->'row'->>'id');
select pg_temp.ok('#D67 applying moves the item''s file to the application, path and name unchanged',
  (select application_id = pg_temp.get('app1')::uuid and reminder_id is null and deleted_at is null
          and pdf_path = pg_temp.get('p1') and pdf_name = pg_temp.today_name('zz_resume_plan_co')
     from public.application_resumes where id = (pg_temp.get('r5a')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#D67 the move is logged: one apply action with before and after',
  (select count(*) = 1 and bool_and(before->>'reminder_id' = pg_temp.get('rem5') and after->>'application_id' = pg_temp.get('app1')
                                    and after->'reminder_id' = 'null'::jsonb)
     from public.actions where table_name = 'application_resumes' and tool = 'apply'
      and row_id = (pg_temp.get('r5a')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('a removed file moves too, and stays removed',
  (select application_id = pg_temp.get('app1')::uuid and reminder_id is null and deleted_at is not null
     from public.application_resumes where id = (pg_temp.get('r5b')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#D67 once applied, the to-apply item takes no more files',
  public.attach_resume_pdf(null, pg_temp.get('rem5')::uuid, pg_temp.pdf(pg_temp.get('rem5')))::jsonb->>'status' = 'invalid');
select pg_temp.ok('the application then takes more files',
  public.attach_resume_pdf(pg_temp.get('app1')::uuid, null, pg_temp.pdf(pg_temp.get('app1')))::jsonb->>'status' = 'saved');
select pg_temp.ok('Undo of the original attach is refused as changed (the file moved since)',
  public.undo_action((pg_temp.get('r5a')::jsonb->>'action_id')::uuid)->>'status' = 'conflict');

-- #D67 Undo of the application: the item opens again and the files stay reachable through it.
select pg_temp.ok('#D67 Undo of the application still works',
  public.undo_action((pg_temp.get('ap1')::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('#D67 after that Undo the to-apply item is open again',
  exists (select 1 from public.open_application_reminders where id = pg_temp.get('rem5')::uuid));
select pg_temp.ok('#D67 its moved files are live, on the undone application the item still links to, and its page lists them',
  (select count(*) = 2 from public.list_resume_files(null, pg_temp.get('rem5')::uuid))
  and (select count(*) = 2 from public.application_resumes where application_id = pg_temp.get('app1')::uuid and deleted_at is null));
select pg_temp.ok('listing the undone application itself still gives the same two files',
  (select count(*) = 2 from public.list_resume_files(pg_temp.get('app1')::uuid, null)));
select pg_temp.ok('#D67 the open item takes files again',
  pg_temp.put('r5c', public.attach_resume_pdf(null, pg_temp.get('rem5')::uuid, pg_temp.pdf(pg_temp.get('rem5')))::text)::jsonb->>'status' = 'saved');

-- #D67 Applying again moves both: the files on the undone application and the new one.
select pg_temp.put('ap2', public.apply_application_reminder(pg_temp.get('rem5')::uuid, '2099-11-03', null)::text);
select pg_temp.put('app2', pg_temp.get('ap2')::jsonb->'row'->>'id');
select pg_temp.ok('#D67 the new application''s page lists all three',
  (select count(*) = 3 from public.list_resume_files(pg_temp.get('app2')::uuid, null)));
select pg_temp.ok('#D67 applying again gathers every live file onto the new application',
  (select count(*) = 3 from public.application_resumes where application_id = pg_temp.get('app2')::uuid and deleted_at is null)
  and not exists (select 1 from public.application_resumes
                  where deleted_at is null and (application_id = pg_temp.get('app1')::uuid or reminder_id = pg_temp.get('rem5')::uuid)));

-- Undo of one move puts that file back on the item.
select pg_temp.put('u3', public.undo_action((select id from public.actions
                       where table_name = 'application_resumes' and tool = 'apply'
                         and row_id = (pg_temp.get('r5c')::jsonb->'row'->>'id')::uuid))::text);
select pg_temp.ok('Undo of a move puts the file back on the to-apply item',
  pg_temp.get('u3')::jsonb->>'status' = 'done'
  and (select reminder_id = pg_temp.get('rem5')::uuid and application_id is null
         from public.application_resumes where id = (pg_temp.get('r5c')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('u3'));

-- An application added from the Applications tab (not the item's Apply) moves them too.
select pg_temp.put('rem6', (public.add_application_reminder('Zz Resume Tab Co', 'SRE', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('r6', public.attach_resume_pdf(null, pg_temp.get('rem6')::uuid, pg_temp.pdf(pg_temp.get('rem6')))::text);
select pg_temp.put('app6', (public.save_application('Zz Resume Tab Co', 'SRE', '2099-11-02', 'Applied', null)::jsonb->'row'->>'id'));
select pg_temp.ok('#D67 an application added any way moves the matching item''s files',
  (select application_id = pg_temp.get('app6')::uuid and reminder_id is null
     from public.application_resumes where id = (pg_temp.get('r6')::jsonb->'row'->>'id')::uuid));

-- Two open items at one company and the position matches neither: nothing moves (as nothing closes).
select pg_temp.put('rem7', (public.add_application_reminder('Zz Resume Two Co', 'Data', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('rem8', (public.add_application_reminder('Zz Resume Two Co', 'Infra', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('r7', public.attach_resume_pdf(null, pg_temp.get('rem7')::uuid, pg_temp.pdf(pg_temp.get('rem7')))::text);
select public.save_application('Zz Resume Two Co', 'Backend', '2099-11-02', 'Applied', null);
select pg_temp.ok('an application that closes no item moves no file',
  (select reminder_id = pg_temp.get('rem7')::uuid and application_id is null
     from public.application_resumes where id = (pg_temp.get('r7')::jsonb->'row'->>'id')::uuid));

-- Files never get stranded. Remove a file on an item, apply, then Undo the remove: the
-- removed row moved with the others, so the Undo reports a conflict and restores nothing.
select pg_temp.put('rem9', (public.add_application_reminder('Zz Resume Strand Co', 'SWE', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('r9', public.attach_resume_pdf(null, pg_temp.get('rem9')::uuid, pg_temp.pdf(pg_temp.get('rem9')))::text);
select pg_temp.put('r9rm', public.remove_resume_file((pg_temp.get('r9')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.put('app9', (public.apply_application_reminder(pg_temp.get('rem9')::uuid, '2099-11-02', null)::jsonb->'row'->>'id'));
select pg_temp.put('u9', public.undo_action((pg_temp.get('r9rm')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('Undo of a removal made before applying is a conflict (the file moved), not a stranded file',
  pg_temp.get('u9')::jsonb->>'status' = 'conflict'
  and (select application_id = pg_temp.get('app9')::uuid and deleted_at is not null
         from public.application_resumes where id = (pg_temp.get('r9')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('u9'));

-- The longer path: attach, apply as A, Undo A, remove the file on the reopened item, apply
-- as B, then Undo the removal.
select pg_temp.put('rem11', (public.add_application_reminder('Zz Resume Long Co', 'SWE', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('r11', public.attach_resume_pdf(null, pg_temp.get('rem11')::uuid, pg_temp.pdf(pg_temp.get('rem11')))::text);
select pg_temp.put('ap11a', public.apply_application_reminder(pg_temp.get('rem11')::uuid, '2099-11-02', null)::text);
select public.undo_action((pg_temp.get('ap11a')::jsonb->>'action_id')::uuid);
select pg_temp.put('r11rm', public.remove_resume_file((pg_temp.get('r11')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.put('ap11b', public.apply_application_reminder(pg_temp.get('rem11')::uuid, '2099-11-03', null)::text);
select pg_temp.put('u11', public.undo_action((pg_temp.get('r11rm')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('that Undo is a conflict, and the removed file sits on B',
  pg_temp.get('u11')::jsonb->>'status' = 'conflict'
  and (select application_id = (pg_temp.get('ap11b')::jsonb->'row'->>'id')::uuid and deleted_at is not null
         from public.application_resumes where id = (pg_temp.get('r11')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('u11'));

-- Apply, Undo, attach on the reopened item, then Redo the application: Redo re-links the
-- item without moving its new file, and the application's page still lists it.
select pg_temp.put('rem10', (public.add_application_reminder('Zz Resume Redo Co', 'SWE', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('ap10', public.apply_application_reminder(pg_temp.get('rem10')::uuid, '2099-11-02', null)::text);
select pg_temp.put('u10', public.undo_action((pg_temp.get('ap10')::jsonb->>'action_id')::uuid)::text);
select pg_temp.put('r10', public.attach_resume_pdf(null, pg_temp.get('rem10')::uuid, pg_temp.pdf(pg_temp.get('rem10')))::text);
select pg_temp.put('redo10', public.undo_action((pg_temp.get('u10')::jsonb->>'redo_id')::uuid)::text);
select pg_temp.ok('after Redo of the application, a file attached in between shows on it',
  pg_temp.get('redo10')::jsonb->>'status' = 'done'
  and exists (select 1 from public.list_resume_files((pg_temp.get('ap10')::jsonb->'row'->>'id')::uuid, null) f
              where f.id = (pg_temp.get('r10')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('redo10'));
-- Whatever happened above, every live file is listed on a page that shows: a live
-- application, or an open to-apply item. A dismissed item keeps its files on purpose (Undo
-- of the dismissal brings them back with it), so those don't count as stranded.
select pg_temp.ok('no live file is stranded (each is listed by a live application or an open to-apply item)',
  not exists (
    select 1 from public.application_resumes f
    where f.deleted_at is null
      and not exists (select 1 from public.application_reminders d where d.id = f.reminder_id and d.deleted_at is not null)
      and not exists (select 1 from public.applications a, public.list_resume_files(a.id, null) l
                      where a.deleted_at is null and l.id = f.id)
      and not exists (select 1 from public.open_application_reminders r, public.list_resume_files(null, r.id) l
                      where l.id = f.id)));
select pg_temp.ok('a removed file isn''t listed, and listing needs exactly one id',
  not exists (select 1 from public.list_resume_files(null, pg_temp.get('rem5')::uuid) f where f.id = (pg_temp.get('r5b')::jsonb->'row'->>'id')::uuid)
  and not exists (select 1 from public.list_resume_files(null, null))
  and not exists (select 1 from public.list_resume_files(pg_temp.get('app2')::uuid, pg_temp.get('rem5')::uuid)));

-- ---- Copy as prompt (P) -----------------------------------------------------------------------

select pg_temp.ok('#P3 the SWE and AI/ML base resumes exist',
  (select array_agg(name order by name) from public.resume_templates where deleted_at is null) @> array['AI/ML', 'SWE']);

select pg_temp.put('tpl', (select id::text from public.resume_templates where name = 'SWE' and deleted_at is null));
select pg_temp.put('before_base', coalesce((select base_text from public.resume_templates where id = pg_temp.get('tpl')::uuid), '<null>'));
select pg_temp.put('t1', public.set_template_base_text(pg_temp.get('tpl')::uuid, E'EXPERIENCE\nBuilt things   ')::text);
select pg_temp.ok('a base resume saves exactly as pasted',
  (select base_text = E'EXPERIENCE\nBuilt things   ' from public.resume_templates where id = pg_temp.get('tpl')::uuid));
select public.undo_action((pg_temp.get('t1')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo restores the previous base resume',
  (select coalesce(base_text, '<null>') = pg_temp.get('before_base') from public.resume_templates where id = pg_temp.get('tpl')::uuid));

-- #P7 Editing the prompt wording changes what the next copy uses; '' goes back to the starter.
select public.set_resume_prompt('Mine: {{company}} {{job_description}}');
select pg_temp.ok('#P7 the prompt wording saves',
  (select resume_prompt = 'Mine: {{company}} {{job_description}}' from public.settings where id = 1));
select pg_temp.ok('saving reports the wording it replaced, for Undo',
  public.set_resume_prompt('')->>'previous' = 'Mine: {{company}} {{job_description}}');
select pg_temp.ok('#P7 clearing it goes back to the starter wording (stored as none)',
  (select resume_prompt is null from public.settings where id = 1));

-- Undo of a prompt save only writes back while the wording is still what that save wrote.
select public.set_resume_prompt('Wording A');
select public.set_resume_prompt('Wording B');
select pg_temp.ok('prompt Undo after a later save is refused, and the later wording stays',
  public.set_resume_prompt('', 'manual', 'Wording A')->>'status' = 'conflict');
select pg_temp.ok('... the later wording stays',
  (select resume_prompt = 'Wording B' from public.settings where id = 1));
select pg_temp.ok('prompt Undo with nothing saved since goes through',
  public.set_resume_prompt('Wording A', 'manual', 'Wording B')->>'status' = 'saved');

-- ---- Security (X) --------------------------------------------------------------------------------
-- pg_temp.as_role and pg_temp.count_as are defined in security.sql's style here as well.
create function pg_temp.as_role(p_role text, p_claims text, p_sql text) returns text
language plpgsql as $$
declare s text;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    s := null;
  exception when others then
    s := sqlstate;
  end;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
  return s;
end $$;

create function pg_temp.count_as(p_claims text, p_sql text) returns text
language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute p_sql into n;
  perform set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
  return n::text;
end $$;

-- #X59 The anon key alone reads and writes none of it.
select pg_temp.ok('#X59 anon cannot read application_resumes',
  pg_temp.as_role('anon', '{}', $$select count(*) from public.application_resumes$$) = '42501');
select pg_temp.ok('#X59 anon cannot read resume_templates',
  pg_temp.as_role('anon', '{}', $$select count(*) from public.resume_templates$$) = '42501');
select pg_temp.ok('#X59 anon cannot read job descriptions',
  pg_temp.as_role('anon', '{}', $$select job_description from public.applications limit 1$$) = '42501');
select pg_temp.ok('#X59 anon cannot read reminder job descriptions',
  pg_temp.as_role('anon', '{}', $$select job_description from public.application_reminders limit 1$$) = '42501');
select pg_temp.ok('#X59 anon cannot search',
  pg_temp.as_role('anon', '{}', $$select public.search_job_descriptions('x')$$) = '42501');
select pg_temp.ok('#X59 anon cannot set a job description',
  pg_temp.as_role('anon', '{}', format($$select public.set_job_description(%L, 'x')$$, pg_temp.get('app'))) = '42501');
select pg_temp.ok('#X59 anon cannot attach a file',
  pg_temp.as_role('anon', '{}', format($$select public.attach_resume_pdf(%L, null, %L)$$, pg_temp.get('app'), pg_temp.get('path'))) = '42501');
select pg_temp.ok('#F4 anon cannot list or read the resumes bucket',
  coalesce(pg_temp.as_role('anon', '{}', $q$do $x$ begin
    if exists (select 1 from storage.objects where bucket_id = 'resumes') then raise exception 'visible'; end if;
  end $x$$q$), '42501') = '42501');
select pg_temp.ok('#F4 anon cannot upload to the resumes bucket',
  pg_temp.as_role('anon', '{}', format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
    pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf')) is not null);

-- Another signed-in user sees nothing.
select pg_temp.ok('another user sees no resume rows',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'select count(*) from public.application_resumes') = '0');
select pg_temp.ok('another user sees no base resumes',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'select count(*) from public.resume_templates') = '0');
select pg_temp.ok('another user sees no resume files',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    $$select count(*) from storage.objects where bucket_id = 'resumes'$$) = '0');
select pg_temp.ok('another user''s search finds nothing',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    $$select (public.search_job_descriptions('quokkaflux')->>'matches')::bigint$$) = '0');

-- #X60 No DELETE succeeds on a new table.
select pg_temp.ok('#X60 no hard delete on application_resumes',
  pg_temp.err($$delete from public.application_resumes where false$$) = '42501');
select pg_temp.ok('#X60 no hard delete on resume_templates',
  pg_temp.err($$delete from public.resume_templates where false$$) = '42501');
select pg_temp.ok('#X60 resume files can''t be deleted from the bucket',
  pg_temp.err(format($q$do $x$ begin
    delete from storage.objects where bucket_id = 'resumes' and name = %L;
    if exists (select 1 from storage.objects where bucket_id = 'resumes' and name = %L) then raise exception 'kept' using errcode = '42501'; end if;
  end $x$$q$, pg_temp.get('path'), pg_temp.get('path'))) is not null);

-- Older application and reminder actions got the new keys, so Undo doesn't see them as conflicts.
select pg_temp.ok('every logged application and reminder row carries job_description, so older Undo still works',
  not exists (select 1 from public.actions
              where table_name in ('applications', 'application_reminders')
                and ((after is not null and not after ? 'job_description') or (before is not null and not before ? 'job_description'))));

-- Undo covers the new tables, and still covers EOD answers and callback updates.
select pg_temp.ok('undo covers application_resumes, resume_templates, eod_answers and callback_updates',
  public.undoable_table('application_resumes') and public.undoable_table('resume_templates')
  and public.undoable_table('eod_answers') and public.undoable_table('callback_updates'));
