-- Resume Studio, slice 1 (20261114100000_resume_slice1): job descriptions, resume PDF rows,
-- base resumes, the prompt setting and job-description search. Spec tests J1-J5, F1-F7,
-- P1-P7, S1-S4 and X59-X64, the parts the database decides.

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

select pg_temp.ok('an empty search returns nothing',
  (public.search_job_descriptions('   ')->>'matches')::int = 0);

-- ---- Resume files (F) ------------------------------------------------------------------------
-- Objects are added straight to storage.objects here (the app uploads through Storage).

select pg_temp.put('path', pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf');
insert into storage.objects (bucket_id, name, metadata)
values ('resumes', pg_temp.get('path'), '{"size": 184000, "mimetype": "application/pdf"}');

select pg_temp.put('f1', public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('path'), 'Ramp resume (final).pdf')::text);
select pg_temp.ok('#F1 attaching a PDF records its name, size and date',
  (select pdf_name = 'Ramp resume (final).pdf' and pdf_bytes = 184000 and created_at is not null
     from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid),
  pg_temp.get('f1'));
select pg_temp.ok('#F7 a PDF attached with no .tex is a valid row with a null tex',
  (select tex is null and tex_hash is null and pdf_path = pg_temp.get('path')
     from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('a retry of the same attach (lost response) reports saved without a second row or action',
  (select r->>'status' = 'saved' and r->>'action_id' is null and r->'row'->>'id' = pg_temp.get('f1')::jsonb->'row'->>'id'
     from (select public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('path'), 'again.pdf')::jsonb as r) x)
  and (select count(*) from public.application_resumes where pdf_path = pg_temp.get('path')) = 1);

-- #F2 Refusals the database makes (the app also checks %PDF before uploading).
select pg_temp.put('big', pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf');
insert into storage.objects (bucket_id, name, metadata) values ('resumes', pg_temp.get('big'), '{"size": 5242881, "mimetype": "application/pdf"}');
select pg_temp.ok('#F2 a file over 5 MB is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('big'), 'big.pdf')::jsonb->>'status' = 'invalid');

select pg_temp.put('txt', pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf');
insert into storage.objects (bucket_id, name, metadata) values ('resumes', pg_temp.get('txt'), '{"size": 120, "mimetype": "text/plain"}');
select pg_temp.ok('#F2 a file stored as anything but application/pdf is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('txt'), 'notes.pdf')::jsonb->>'status' = 'invalid');

select pg_temp.ok('a path that was never uploaded is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf', 'x.pdf')::jsonb->>'status' = 'invalid');
select pg_temp.ok('a path in another application''s folder is refused',
  public.attach_resume_pdf(pg_temp.get('newer')::uuid, pg_temp.get('path'), 'x.pdf')::jsonb->>'status' = 'invalid');
select pg_temp.ok('a path made from the file''s own name is refused',
  public.attach_resume_pdf(pg_temp.get('app')::uuid, pg_temp.get('app') || '/Ramp resume.pdf', 'Ramp resume.pdf')::jsonb->>'status' = 'invalid');
select pg_temp.ok('Storage refuses an object name outside <application_id>/<uuid>.pdf',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
                     pg_temp.get('app') || '/../../evil.pdf')) = '42501');

-- #F5 Remove soft-deletes the row and keeps the file; Undo restores it.
select pg_temp.put('rm', public.remove_resume_file((pg_temp.get('f1')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.ok('#F5 remove soft-deletes the row',
  (select deleted_at is not null from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#F5 the file stays in the bucket',
  exists (select 1 from storage.objects where bucket_id = 'resumes' and name = pg_temp.get('path')));
select public.undo_action((pg_temp.get('rm')::jsonb->>'action_id')::uuid);
select pg_temp.ok('#F5 Undo restores it',
  (select deleted_at is null from public.application_resumes where id = (pg_temp.get('f1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('Undo of an attach soft-deletes the row',
  public.undo_action((pg_temp.get('f1')::jsonb->>'action_id')::uuid)->>'status' in ('done', 'conflict'));

select pg_temp.ok('a row needs a .tex or a PDF (has_content)',
  pg_temp.err(format($$insert into public.application_resumes (application_id) values (%L)$$, pg_temp.get('app'))) = '23514');

-- #F4 The bucket is private: no public URL.
select pg_temp.ok('#F4 the resumes bucket is private, 5 MB, PDF only',
  (select not public and file_size_limit = 5242880 and allowed_mime_types = array['application/pdf'] from storage.buckets where id = 'resumes'));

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
  pg_temp.as_role('anon', '{}', format($$select public.attach_resume_pdf(%L, %L, 'x.pdf')$$, pg_temp.get('app'), pg_temp.get('path'))) = '42501');
select pg_temp.ok('#F4 anon cannot list or read the resumes bucket',
  coalesce(pg_temp.as_role('anon', '{}', $$do $x$ begin
    if exists (select 1 from storage.objects where bucket_id = 'resumes') then raise exception 'visible'; end if;
  end $x$$$), '42501') = '42501');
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
  pg_temp.err(format($$do $x$ begin
    delete from storage.objects where bucket_id = 'resumes' and name = %L;
    if exists (select 1 from storage.objects where bucket_id = 'resumes' and name = %L) then raise exception 'kept' using errcode = '42501'; end if;
  end $x$$$, pg_temp.get('path'), pg_temp.get('path'))) is not null);

-- Older application and reminder actions got the new keys, so Undo doesn't see them as conflicts.
select pg_temp.ok('every logged application and reminder row carries job_description, so older Undo still works',
  not exists (select 1 from public.actions
              where table_name in ('applications', 'application_reminders')
                and ((after is not null and not after ? 'job_description') or (before is not null and not before ? 'job_description'))));

-- Undo covers the new tables, and still covers EOD answers and callback updates.
select pg_temp.ok('undo covers application_resumes, resume_templates, eod_answers and callback_updates',
  public.undoable_table('application_resumes') and public.undoable_table('resume_templates')
  and public.undoable_table('eod_answers') and public.undoable_table('callback_updates'));
