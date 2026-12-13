-- Importing applications from a CSV (20261213200000_import_applications): one call inserts and
-- logs each row, one undo_actions over its ids takes it all back, replace and its Undo restore
-- the row, a bad row refuses the whole call, and one user's import never touches another's rows.
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213200000_import_applications. Until then this file
-- fails (there is no import_applications). Before then, scripts/check-import-applications.mjs
-- checks the same on a local copy, and times 5,000 rows.
--
-- Works as a login created inside the transaction, so it reads only its own rows; the owner's
-- rows are touched only by the RLS check, which reads one row it made itself.

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'import-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

-- ---- Import, then Undo ---------------------------------------------------------------------
select pg_temp.put('a', public.import_applications(
  '[{"company": " ZZ Acme ", "position": "SWE", "applied_date": "2026-11-02"},
    {"company": "ZZ Globex", "position": "Intern", "applied_date": "2026-02-28", "status": "rejected", "link": "https://globex.example/1"}]',
  'skip')::text);
select pg_temp.ok('an import inserts each row, with one action each',
  pg_temp.get('a')::jsonb->>'status' = 'saved' and (pg_temp.get('a')::jsonb->>'inserted')::int = 2
  and jsonb_array_length(pg_temp.get('a')::jsonb->'action_ids') = 2, pg_temp.get('a'));
select pg_temp.ok('rows are trimmed, marked as imported, and a status matches the user''s in any case',
  (select count(*) from public.applications
   where import_id = (pg_temp.get('a')::jsonb->>'import_id')::uuid and source = 'import' and deleted_at is null
     and ((company = 'ZZ Acme' and status = public.application_status_name('Applied'))
          or (company = 'ZZ Globex' and status = public.application_status_name('Rejected')))) = 2);
select pg_temp.ok('each action''s after carries source and import_id',
  (select count(*) from public.actions
   where id in (select jsonb_array_elements_text(pg_temp.get('a')::jsonb->'action_ids')::uuid)
     and tool = 'import' and after->>'source' = 'import' and after->>'import_id' = pg_temp.get('a')::jsonb->>'import_id') = 2);
select pg_temp.put('undo_a', public.undo_actions(array(select jsonb_array_elements_text(pg_temp.get('a')::jsonb->'action_ids')::uuid),
                                                  (pg_temp.get('a')::jsonb->'action_ids'->>0)::uuid)->>'status');
-- A separate statement: one that ran the undo would still see the rows from before it.
select pg_temp.ok('undo_actions over every id returned leaves none of the import live',
  pg_temp.get('undo_a') = 'done'
  and not exists (select 1 from public.applications
                  where import_id = (pg_temp.get('a')::jsonb->>'import_id')::uuid and deleted_at is null));

-- ---- Duplicates ----------------------------------------------------------------------------
insert into public.applications (company, position, applied_date, status, posting_url)
values ('ZZ Initech', 'Backend', '2026-10-01', public.application_status_name('Applied'), 'https://initech.example/old');
select pg_temp.put('orig', (select to_jsonb(a)::text from public.applications a where company = 'ZZ Initech' and deleted_at is null));

select pg_temp.put('skip', public.import_applications(
  '[{"company": "zz initech", "position": "BACKEND", "applied_date": "2026-12-01"},
    {"company": "ZZ Hooli", "position": "SRE", "applied_date": "2026-12-01"}]', 'skip')::text);
select pg_temp.ok('skip leaves a live duplicate (any case) as it was and imports the rest',
  (pg_temp.get('skip')::jsonb->>'inserted')::int = 1 and (pg_temp.get('skip')::jsonb->>'skipped')::int = 1
  and (select to_jsonb(a)::text from public.applications a where id = (pg_temp.get('orig')::jsonb->>'id')::uuid) = pg_temp.get('orig'),
  pg_temp.get('skip'));

select pg_temp.put('rep', public.import_applications(
  '[{"company": "ZZ INITECH", "position": "backend", "applied_date": "2026-12-05", "status": "Interview"}]', 'replace')::text);
select pg_temp.ok('replace sets the date and status and keeps the link when the row gives none',
  (pg_temp.get('rep')::jsonb->>'replaced')::int = 1
  and exists (select 1 from public.applications where id = (pg_temp.get('orig')::jsonb->>'id')::uuid
              and applied_date = '2026-12-05' and status = public.application_status_name('Interview')
              and posting_url = 'https://initech.example/old' and source is null),
  pg_temp.get('rep'));
select public.undo_actions(array(select jsonb_array_elements_text(pg_temp.get('rep')::jsonb->'action_ids')::uuid),
                           (pg_temp.get('rep')::jsonb->'action_ids'->>0)::uuid);
select pg_temp.ok('Undo of a replace restores the original row exactly',
  (select to_jsonb(a)::text from public.applications a where id = (pg_temp.get('orig')::jsonb->>'id')::uuid) = pg_temp.get('orig'));

-- ---- A bad row refuses the whole call ------------------------------------------------------
select pg_temp.put('n0', (select count(*)::text from public.applications));
select pg_temp.ok(format('%s refuses the whole call', label),
  r->>'status' = 'invalid' and r->>'detail' like 'Row 2%' and (select count(*)::text from public.applications) = pg_temp.get('n0'),
  r::text)
from (values
  ('a missing position', '{"company": "ZZ X", "position": " ", "applied_date": "2026-01-01"}'),
  ('Feb 30', '{"company": "ZZ X", "position": "Y", "applied_date": "2026-02-30"}'),
  ('a US date', '{"company": "ZZ X", "position": "Y", "applied_date": "1/2/2026"}'),
  ('an unknown status', '{"company": "ZZ X", "position": "Y", "applied_date": "2026-01-01", "status": "ZZ Ghosted"}'),
  ('a link that isn''t http', '{"company": "ZZ X", "position": "Y", "applied_date": "2026-01-01", "link": "javascript:alert(1)"}'),
  ('a repeat of an earlier row', '{"company": "zz good", "position": "ROW", "applied_date": "2026-01-01"}')
) v(label, bad),
lateral (select public.import_applications(
  jsonb_build_array('{"company": "ZZ Good", "position": "Row", "applied_date": "2026-01-01"}'::jsonb, bad::jsonb), 'skip') r) x;
select pg_temp.ok('over 5,000 rows is refused',
  public.import_applications(
    (select jsonb_agg(jsonb_build_object('company', 'ZZ C' || g, 'position', 'P', 'applied_date', '2026-01-01')) from generate_series(1, 5001) g),
    'skip')->>'status' = 'invalid');

-- ---- RLS: another user's rows are out of reach ---------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('owner'), 'role', 'authenticated')::text, true);
select pg_temp.put('mine', (public.import_applications(
  '[{"company": "ZZ Import RLS Co", "position": "Eng", "applied_date": "2026-03-01"}]', 'skip')->>'import_id'));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);
select pg_temp.put('theirs', public.import_applications(
  '[{"company": "ZZ Import RLS Co", "position": "Eng", "applied_date": "2026-04-01"}]', 'replace')::text);
select pg_temp.ok('a user''s replace doesn''t see another user''s row: it inserts their own',
  (pg_temp.get('theirs')::jsonb->>'inserted')::int = 1 and (pg_temp.get('theirs')::jsonb->>'replaced')::int = 0,
  pg_temp.get('theirs'));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('owner'), 'role', 'authenticated')::text, true);
select pg_temp.ok('and the other user''s row is unchanged',
  exists (select 1 from public.applications where import_id = pg_temp.get('mine')::uuid
          and applied_date = '2026-03-01' and user_id = pg_temp.get('owner')::uuid));

select pg_temp.ok('anon can''t call it; a signed-in user can',
  not has_function_privilege('anon', 'public.import_applications(jsonb, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.import_applications(jsonb, text, text)', 'execute'));
