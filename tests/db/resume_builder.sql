-- Resume Studio, slice 3 (20261126130000_resume_builder): Copy LaTeX snapshots, Save to bank
-- from the builder, "Use current resume as base", and applying a to-apply item that has
-- snapshots. Spec tests B52 (one snapshot per hash), B53 (the bank never changes a snapshot),
-- K54 (Save to bank), K56 (bank edits leave applications alone), K57 (base selection and text),
-- D67 (the builder on to-apply items), the parts the database decides.
-- Names start with "Zz"; it all rolls back anyway.

create function pg_temp.h(p text) returns text language sql immutable as $$
  select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

select pg_temp.put('app', (public.save_application('Zz Snapshot Co', 'Platform Engineer', '2099-11-01', 'Applied', null)::jsonb->'row'->>'id'));
select pg_temp.put('tpl', (select id::text from public.resume_templates where deleted_at is null order by created_at limit 1));
select pg_temp.put('tex1', E'\\documentclass{article}\n\\begin{document}\n\\section{Experience}\nZz one – “quoted” 🚀\n\\end{document}\n');
select pg_temp.put('sel1', '{"sectionOrder": ["Experience"], "entries": [{"kind": "experience", "title": "Zz Engineer", "org": "Zz Acme", "bullets": [{"body": "Zz one", "format": "plain", "id": null}]}], "skillLines": [{"category": "Zz Languages", "body": "Go"}]}');

-- ---- Saving (B52) ---------------------------------------------------------------------------
select pg_temp.put('actions0', (select count(*)::text from public.actions));
select pg_temp.put('s1', public.save_resume_snapshot(pg_temp.get('app')::uuid, null, pg_temp.get('tpl')::uuid,
  pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))::text);
select pg_temp.ok('#B52 Copy LaTeX saves a snapshot', pg_temp.get('s1')::jsonb->>'status' = 'saved', pg_temp.get('s1'));
select pg_temp.put('s1id', pg_temp.get('s1')::jsonb->'row'->>'id');
select pg_temp.ok('#B52 the snapshot holds the exact tex, its hash, the frozen selection and the template',
  (select tex = pg_temp.get('tex1') and tex_hash = pg_temp.h(pg_temp.get('tex1')) and selection = pg_temp.get('sel1')::jsonb
          and template_id is not distinct from pg_temp.get('tpl')::uuid and application_id = pg_temp.get('app')::uuid
          and reminder_id is null and pdf_path is null
   from public.application_resumes where id = pg_temp.get('s1id')::uuid));
select pg_temp.ok('#B52 saving logs one actions row', (select count(*) from public.actions) - pg_temp.get('actions0')::bigint = 1
  and (pg_temp.get('s1')::jsonb->>'action_id') is not null);
select pg_temp.ok('the reply leaves out the tex and selection',
  not (pg_temp.get('s1')::jsonb->'row' ? 'tex') and not (pg_temp.get('s1')::jsonb->'row' ? 'selection'));

select pg_temp.put('s1b', public.save_resume_snapshot(pg_temp.get('app')::uuid, null, pg_temp.get('tpl')::uuid,
  pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))::text);
select pg_temp.ok('#B52 copying again with no change saves no second row',
  pg_temp.get('s1b')::jsonb->>'status' = 'exists' and pg_temp.get('s1b')::jsonb->'row'->>'id' = pg_temp.get('s1id')
  and (pg_temp.get('s1b')::jsonb->'action_id') = 'null'::jsonb
  and (select count(*) from public.application_resumes where application_id = pg_temp.get('app')::uuid and deleted_at is null) = 1, pg_temp.get('s1b'));
select pg_temp.ok('#B52 ... and logs no actions row', (select count(*) from public.actions) - pg_temp.get('actions0')::bigint = 1);

select pg_temp.put('tex2', pg_temp.get('tex1') || '% changed');
select pg_temp.put('s2', public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null,
  pg_temp.get('sel1')::jsonb, pg_temp.get('tex2'), pg_temp.h(pg_temp.get('tex2')))::text);
select pg_temp.ok('#B52 a change saves a new row', pg_temp.get('s2')::jsonb->>'status' = 'saved'
  and (select count(*) from public.application_resumes where application_id = pg_temp.get('app')::uuid and deleted_at is null) = 2);
select pg_temp.ok('both rows list in the Resume row',
  (select array_agg(id::text order by id) from public.list_resume_files(pg_temp.get('app')::uuid, null))
    = (select array_agg(x order by x) from unnest(array[pg_temp.get('s2')::jsonb->'row'->>'id', pg_temp.get('s1id')]) x));

-- Undo removes the snapshot; copying the same LaTeX again then saves it again.
select public.undo_action((pg_temp.get('s2')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo of a snapshot removes it (soft delete)',
  (select deleted_at is not null from public.application_resumes where id = (pg_temp.get('s2')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('after Undo, the same LaTeX saves a new row',
  public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex2'), pg_temp.h(pg_temp.get('tex2')))->>'status' = 'saved');

-- ---- Refusals -------------------------------------------------------------------------------
select pg_temp.ok('a hash that is not the tex''s SHA-256 is refused',
  public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1') || ' ', pg_temp.h(pg_temp.get('tex1')))->>'status' = 'invalid');
select pg_temp.ok('an uppercase or short hash is refused',
  public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), upper(pg_temp.h(pg_temp.get('tex1'))))->>'status' = 'invalid'
  and public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), 'abc')->>'status' = 'invalid'
  and public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), null)->>'status' = 'invalid');
select pg_temp.ok('both parents, or neither, are refused',
  public.save_resume_snapshot(pg_temp.get('app')::uuid, pg_temp.get('app')::uuid, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'invalid'
  and public.save_resume_snapshot(null, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'invalid');
select pg_temp.ok('empty tex is refused',
  public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('sel1')::jsonb, '  ', pg_temp.h('  '))->>'status' = 'invalid');
select pg_temp.ok('a selection without entries and skillLines arrays is refused',
  public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, '{"entries": []}'::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'invalid'
  and public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, null, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'invalid');
select pg_temp.ok('an unknown application or template is not_found',
  public.save_resume_snapshot(gen_random_uuid(), null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'not_found'
  and public.save_resume_snapshot(pg_temp.get('app')::uuid, null, gen_random_uuid(), pg_temp.get('sel1')::jsonb, pg_temp.get('tex1') || 'x', pg_temp.h(pg_temp.get('tex1') || 'x'))->>'status' = 'not_found');
select pg_temp.ok('the dedupe index refuses a second live row with the same hash on an application',
  pg_temp.err(format('insert into public.application_resumes (application_id, tex, tex_hash) values (%L, %L, %L)',
    pg_temp.get('app'), pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))) = '23505');

-- ---- To-apply items (D67) -------------------------------------------------------------------
select pg_temp.put('rem', (public.add_application_reminder('Zz Snapshot Planned', 'ML Engineer', '2099-11-01')::jsonb->'row'->>'id'));
select pg_temp.put('r1', public.save_resume_snapshot(null, pg_temp.get('rem')::uuid, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))::text);
select pg_temp.ok('#D67 a snapshot saves on a to-apply item', pg_temp.get('r1')::jsonb->>'status' = 'saved'
  and (select reminder_id = pg_temp.get('rem')::uuid and application_id is null from public.application_resumes where id = (pg_temp.get('r1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#B52 the same LaTeX again on the to-apply item saves no second row',
  public.save_resume_snapshot(null, pg_temp.get('rem')::uuid, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'exists');
select pg_temp.ok('the reminder dedupe index refuses a second live row with the same hash',
  pg_temp.err(format('insert into public.application_resumes (reminder_id, tex, tex_hash) values (%L, %L, %L)',
    pg_temp.get('rem'), pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))) = '23505');

-- Applying moves it onto the application; the reminder then refuses new snapshots.
select pg_temp.put('ap1', public.apply_application_reminder(pg_temp.get('rem')::uuid, '2099-11-02', null)::text);
select pg_temp.put('app1', pg_temp.get('ap1')::jsonb->'row'->>'id');
select pg_temp.ok('applying moves the snapshot onto the application',
  (select application_id = pg_temp.get('app1')::uuid and reminder_id is null and deleted_at is null
   from public.application_resumes where id = (pg_temp.get('r1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('an applied to-apply item refuses a snapshot (save it on the application)',
  public.save_resume_snapshot(null, pg_temp.get('rem')::uuid, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex2'), pg_temp.h(pg_temp.get('tex2')))->>'status' = 'invalid');
select pg_temp.ok('the same LaTeX on the application is already saved',
  public.save_resume_snapshot(pg_temp.get('app1')::uuid, null, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'exists');

-- Undo the application: the to-apply item opens again and still lists the moved snapshot
-- (through its link), so the same LaTeX copied there counts as already saved.
select public.undo_action((pg_temp.get('ap1')::jsonb->>'action_id')::uuid);
select pg_temp.ok('after Undo of applying, the to-apply item lists the snapshot and dedupes against it',
  (select count(*) from public.list_resume_files(null, pg_temp.get('rem')::uuid) where tex_hash = pg_temp.h(pg_temp.get('tex1'))) = 1
  and public.save_resume_snapshot(null, pg_temp.get('rem')::uuid, null, pg_temp.get('sel1')::jsonb, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')))->>'status' = 'exists');

-- Two live snapshots with one hash meeting on the new application (one on the reminder, one on
-- the deleted application it links to; reached here by a direct insert): applying keeps the
-- older live and moves the other removed, so the apply never fails on the dedupe index.
with x as (
  insert into public.application_resumes (reminder_id, tex, tex_hash, selection)
  values (pg_temp.get('rem')::uuid, pg_temp.get('tex1'), pg_temp.h(pg_temp.get('tex1')), pg_temp.get('sel1')::jsonb) returning id)
select pg_temp.put('dup', (select id::text from x));
select pg_temp.put('ap2', public.apply_application_reminder(pg_temp.get('rem')::uuid, '2099-11-03', null)::text);
select pg_temp.put('app2', pg_temp.get('ap2')::jsonb->'row'->>'id');
select pg_temp.ok('applying again succeeds with two same-hash snapshots', pg_temp.get('ap2')::jsonb->>'status' = 'saved', pg_temp.get('ap2'));
-- (In one test transaction both rows share created_at, so which one stays is the lower id.)
select pg_temp.put('keep', (select id::text from public.application_resumes
  where id in (pg_temp.get('dup')::uuid, (pg_temp.get('r1')::jsonb->'row'->>'id')::uuid) order by created_at, id limit 1));
select pg_temp.put('gone', (select id::text from public.application_resumes
  where id in (pg_temp.get('dup')::uuid, (pg_temp.get('r1')::jsonb->'row'->>'id')::uuid) and id <> pg_temp.get('keep')::uuid));
select pg_temp.ok('the first snapshot moves live onto the new application',
  (select application_id = pg_temp.get('app2')::uuid and deleted_at is null
   from public.application_resumes where id = pg_temp.get('keep')::uuid));
select pg_temp.ok('the duplicate moves too, removed, and the application lists the LaTeX once',
  (select application_id = pg_temp.get('app2')::uuid and reminder_id is null and deleted_at is not null
   from public.application_resumes where id = pg_temp.get('gone')::uuid)
  and (select count(*) from public.list_resume_files(pg_temp.get('app2')::uuid, null) where tex_hash = pg_temp.h(pg_temp.get('tex1'))) = 1);
select pg_temp.put('goneact', (select id::text from public.actions where table_name = 'application_resumes' and row_id = pg_temp.get('gone')::uuid
  and tool = 'apply' and after->>'application_id' = pg_temp.get('app2')));
select pg_temp.put('gonebefore', (select before::text from public.actions where id = pg_temp.get('goneact')::uuid));
select pg_temp.ok('the duplicate''s move is logged (before and after)',
  (select before->>'deleted_at' is null and after->>'deleted_at' is not null from public.actions where id = pg_temp.get('goneact')::uuid));
select public.undo_action(pg_temp.get('goneact')::uuid);
select pg_temp.ok('Undo of that move puts the duplicate back, live, where it was',
  (select to_jsonb(f) = pg_temp.get('gonebefore')::jsonb and deleted_at is null
   from public.application_resumes f where id = pg_temp.get('gone')::uuid));

-- ---- The bank never changes a snapshot (B53, K56) ---------------------------------------------
select pg_temp.put('ent', (public.add_resume_entry('experience', 'Zz Builder Role', 'Zz Builder Org', null, 'May 2025 – Aug 2025', null, null, '{swe}')::jsonb->'row'->>'id'));
select pg_temp.put('b1', public.save_bullet_to_bank(pg_temp.get('ent')::uuid, 'Zz shipped 40% faster builds', 'plain', '{swe}')::text);
select pg_temp.ok('#K54 Save to bank inserts a new bullet with the chosen tags',
  pg_temp.get('b1')::jsonb->>'status' = 'saved'
  and (select tags = '{swe}' and source = 'bank' and format = 'plain' from public.resume_bullets where id = (pg_temp.get('b1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#K54 identical text says it''s already there and adds nothing',
  public.save_bullet_to_bank(pg_temp.get('ent')::uuid, 'Zz shipped 40% faster builds', 'plain', '{aiml}')->>'status' = 'exists'
  and (select count(*) from public.resume_bullets where entry_id = pg_temp.get('ent')::uuid and deleted_at is null) = 1);
select pg_temp.put('selB', jsonb_build_object('entries', jsonb_build_array(jsonb_build_object(
  'id', pg_temp.get('ent'), 'kind', 'experience', 'title', 'Zz Builder Role', 'org', 'Zz Builder Org', 'datesText', 'May 2025 – Aug 2025',
  'bullets', jsonb_build_array(jsonb_build_object('id', pg_temp.get('b1')::jsonb->'row'->>'id', 'body', 'Zz shipped 40% faster builds', 'format', 'plain')))),
  'skillLines', '[]'::jsonb)::text);
select pg_temp.put('texB', E'\\begin{document}\nZz shipped 40\\% faster builds\n\\end{document}\n');
select pg_temp.put('sB', public.save_resume_snapshot(pg_temp.get('app')::uuid, null, null, pg_temp.get('selB')::jsonb, pg_temp.get('texB'), pg_temp.h(pg_temp.get('texB')))::text);
select public.update_resume_bullet((pg_temp.get('b1')::jsonb->'row'->>'id')::uuid, 'Zz rewritten in the bank', 'plain', '{swe,aiml}');
select public.update_resume_entry(pg_temp.get('ent')::uuid, 'Zz Renamed Role', 'Zz Builder Org', null, 'May 2025 – Aug 2025', null, null, '{swe}');
select public.delete_resume_bullet((pg_temp.get('b1')::jsonb->'row'->>'id')::uuid);
select pg_temp.ok('#B53 #K56 editing and deleting bank rows leaves the saved tex and selection unchanged',
  (select tex = pg_temp.get('texB') and selection = pg_temp.get('selB')::jsonb
   from public.application_resumes where id = (pg_temp.get('sB')::jsonb->'row'->>'id')::uuid));

select pg_temp.put('b2', public.save_bullet_to_bank(pg_temp.get('ent')::uuid, 'Zz a second bullet', 'latex', '{aiml}')::text);
select public.undo_action((pg_temp.get('b2')::jsonb->>'action_id')::uuid);
select pg_temp.ok('#K54 Undo removes a bullet saved to the bank',
  (select deleted_at is not null from public.resume_bullets where id = (pg_temp.get('b2')::jsonb->'row'->>'id')::uuid));

-- ---- Use current resume as base (K57) ---------------------------------------------------------
select pg_temp.put('b3', (public.save_bullet_to_bank(pg_temp.get('ent')::uuid, 'Zz base bullet', 'plain', '{swe}')::jsonb->'row'->>'id'));
select pg_temp.put('t1', public.update_resume_template(pg_temp.get('tpl')::uuid, null, null, null, null,
  jsonb_build_object('entries', jsonb_build_array(jsonb_build_object('entry_id', pg_temp.get('ent'), 'bullet_ids', jsonb_build_array(pg_temp.get('b3')))), 'skill_lines', '[]'::jsonb),
  E'EXPERIENCE\nZz Renamed Role, Zz Builder Org\n- Zz base bullet')::text);
select pg_temp.ok('#K57 Use current resume as base sets base_selection and base_text, with Undo',
  pg_temp.get('tpl') is null or (pg_temp.get('t1')::jsonb->>'status' = 'saved' and (pg_temp.get('t1')::jsonb->>'action_id') is not null
  and (select base_selection->'entries'->0->>'entry_id' = pg_temp.get('ent') and base_text like 'EXPERIENCE%'
       from public.resume_templates where id = pg_temp.get('tpl')::uuid)), pg_temp.get('t1'));
select pg_temp.ok('#K57 a base_selection pointing at a bullet of another entry is refused',
  pg_temp.get('tpl') is null or public.update_resume_template(pg_temp.get('tpl')::uuid, null, null, null, null,
    jsonb_build_object('entries', jsonb_build_array(jsonb_build_object('entry_id', gen_random_uuid(), 'bullet_ids', jsonb_build_array(pg_temp.get('b3')))), 'skill_lines', '[]'::jsonb),
    null)->>'status' = 'invalid');

-- ---- Security ----------------------------------------------------------------------------------
select pg_temp.ok('anon cannot run save_resume_snapshot',
  not has_function_privilege('anon', 'public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text)', 'execute'));
select pg_temp.ok('save_resume_snapshot is security invoker',
  not (select prosecdef from pg_proc where oid = 'public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text)'::regprocedure));
select pg_temp.ok('no DELETE on application_resumes',
  pg_temp.err(format('delete from public.application_resumes where id = %L', pg_temp.get('s1id'))) = '42501');
