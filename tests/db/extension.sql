-- The Chrome extension's database side (20261201100000_extension): tokens, captures, Undo.
-- Spec "TALOS Chrome Extension", tests 5-11 (the database parts), and saving onto a picked
-- to-apply item (20261211143000_extension_attach_to_apply).

-- ---- Tokens (spec 11) ------------------------------------------------------------------------
select pg_temp.put('tok', public.create_extension_token()::text);
select pg_temp.ok('create_extension_token returns a talos_ext_ token once, 74 characters',
  (pg_temp.get('tok'))::jsonb->>'token' ~ '^talos_ext_[0-9a-f]{64}$', null);
select pg_temp.ok('only the SHA-256 of the token is stored',
  (select count(*) = 1 from public.extension_tokens t
   where t.id = ((pg_temp.get('tok'))::jsonb->'row'->>'id')::uuid)
  and pg_temp.err($q$ select token_hash from public.extension_tokens $q$) = '42501');
select pg_temp.ok('the owner can list tokens without their hashes',
  pg_temp.err($q$ select id, created_at, last_used_at, revoked_at from public.extension_tokens $q$) is null);
select pg_temp.ok('the actions row for a new token holds no hash and no token',
  (select after ? 'token_hash' = false and after::text not like '%talos_ext_%' from public.actions
   where id = ((pg_temp.get('tok'))::jsonb->>'action_id')::uuid));
select pg_temp.ok('the owner cannot write a hash or a last-used time directly',
  pg_temp.err($q$ update public.extension_tokens set last_used_at = now() $q$) = '42501');
select pg_temp.ok('no DELETE on tokens',
  pg_temp.err($q$ delete from public.extension_tokens $q$) = '42501');
select pg_temp.put('rev', public.revoke_extension_token(((pg_temp.get('tok'))::jsonb->'row'->>'id')::uuid)->>'status');
select pg_temp.ok('revoke_extension_token sets revoked_at',
  pg_temp.get('rev') = 'saved'
  and (select revoked_at is not null from public.extension_tokens where id = ((pg_temp.get('tok'))::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('revoking twice is not_found',
  public.revoke_extension_token(((pg_temp.get('tok'))::jsonb->'row'->>'id')::uuid)->>'status' = 'not_found');
select pg_temp.ok('Undo cannot bring a revoked token back',
  public.undo_action((select id from public.actions where table_name = 'extension_tokens' order by created_at desc limit 1))->>'status' = 'unsupported');
select pg_temp.ok('anon cannot create tokens',
  not has_function_privilege('anon', 'public.create_extension_token(text)', 'execute'));
select pg_temp.ok('the server (service_role) cannot create tokens, only check them',
  not has_function_privilege('service_role', 'public.create_extension_token(text)', 'execute')
  and has_column_privilege('service_role', 'public.extension_tokens', 'token_hash', 'select')
  and has_column_privilege('service_role', 'public.extension_tokens', 'last_used_at', 'update')
  and not has_column_privilege('service_role', 'public.extension_tokens', 'revoked_at', 'update'));

-- ---- Add to to-apply (spec 5) -----------------------------------------------------------------
select pg_temp.put('ta', public.extension_save_to_apply('Zeta Ext Co', 'Backend Engineer', 'https://jobs.example.com/zeta/1?utm_source=x',
  E'  Build things.\n\nVerbatim  ', null)::text);
select pg_temp.ok('to-apply capture is saved with an action id',
  (pg_temp.get('ta'))::jsonb->>'status' = 'saved' and (pg_temp.get('ta'))::jsonb->>'action_id' is not null, pg_temp.get('ta'));
select pg_temp.ok('one to-apply item, with the exact link and the description verbatim, noted today',
  (select count(*) = 1 from public.application_reminders r where r.company = 'Zeta Ext Co' and r.deleted_at is null
     and r.posting_url = 'https://jobs.example.com/zeta/1?utm_source=x'
     and r.job_description = E'  Build things.\n\nVerbatim  ' and r.noted_date = public.owner_today()));
select pg_temp.ok('every write of the capture is logged as the extension and recorded under its action_id',
  (select count(*) = 3 and bool_and(a.tool = 'extension') from public.actions a join public.extension_capture_actions c on c.action_id = a.id
   where c.capture_action_id = ((pg_temp.get('ta'))::jsonb->>'action_id')::uuid));
select pg_temp.ok('the capture result carries no job text',
  (pg_temp.get('ta'))::text not like '%Build things%');

-- ---- Duplicates (spec 8) ----------------------------------------------------------------------
select pg_temp.ok('the same link matches the to-apply item',
  (select jsonb_array_length(public.extension_find_matches('https://jobs.example.com/zeta/1?utm_source=x', 'Other', 'Other')) = 1));
select pg_temp.ok('the same company and role match, case and outer spaces ignored',
  (select m->>'kind' = 'to_apply' and (m->>'same_link')::boolean = false and (m->>'has_description')::boolean
   from jsonb_array_elements(public.extension_find_matches('https://other.example.com/', '  zeta ext co ', 'BACKEND ENGINEER')) m));
select pg_temp.ok('a match carries the md5 of its description (for approvals), never the text',
  (select m->>'description_version' = md5(E'  Build things.\n\nVerbatim  ') and m::text not like '%Build things%'
   from jsonb_array_elements(public.extension_find_matches('https://jobs.example.com/zeta/1?utm_source=x', '', '')) m));
select pg_temp.ok('a different role at the same company does not match',
  jsonb_array_length(public.extension_find_matches('https://other.example.com/', 'Zeta Ext Co', 'Frontend Engineer')) = 0);
select pg_temp.ok('a second to-apply save for the same company and role creates nothing',
  public.extension_save_to_apply('zeta ext co', 'backend engineer', '', '', null)->>'status' = 'conflict'
  and (select count(*) = 1 from public.application_reminders where lower(company) = 'zeta ext co' and deleted_at is null));

-- ---- Mark applied on the to-apply item (spec 6) ----------------------------------------------
select pg_temp.put('ap', public.extension_mark_applied(((pg_temp.get('ta'))::jsonb->'row'->>'id')::uuid, 'Zeta Ext Co', 'Backend Engineer',
  'https://jobs.example.com/zeta/1?utm_source=x', 'a different description', null, null, null)::text);
select pg_temp.ok('mark applied moves the to-apply item',
  (pg_temp.get('ap'))::jsonb->>'status' = 'saved' and ((pg_temp.get('ap'))::jsonb->>'from_to_apply')::boolean, pg_temp.get('ap'));
select pg_temp.ok('the application keeps the to-apply item''s description and link, dated today, status Applied',
  (select a.job_description = E'  Build things.\n\nVerbatim  ' and a.posting_url = 'https://jobs.example.com/zeta/1?utm_source=x'
          and a.applied_date = public.owner_today() and a.status = 'Applied'
   from public.applications a where a.id = ((pg_temp.get('ap'))::jsonb->'row'->>'id')::uuid)
  and ((pg_temp.get('ap'))::jsonb->>'description_kept')::boolean);
select pg_temp.ok('the to-apply item is no longer open',
  not exists (select 1 from public.open_application_reminders where id = ((pg_temp.get('ta'))::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('the application now matches the link (a duplicate)',
  (select bool_and(m->>'kind' = 'application') from jsonb_array_elements(public.extension_find_matches('https://jobs.example.com/zeta/1?utm_source=x', 'x', 'y')) m));

-- ---- Undo restores the moved item (spec 9) -----------------------------------------------------
select pg_temp.ok('undo of the mark-applied is done',
  public.extension_undo(((pg_temp.get('ap'))::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('undo covers exactly the capture''s own writes (the to-apply item stays live)',
  (select deleted_at is null from public.application_reminders where id = ((pg_temp.get('ta'))::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('after undo the application is soft-deleted and the to-apply item is open again with its description',
  (select deleted_at is not null from public.applications where id = ((pg_temp.get('ap'))::jsonb->'row'->>'id')::uuid)
  and exists (select 1 from public.open_application_reminders o join public.application_reminders r using (id)
              where o.id = ((pg_temp.get('ta'))::jsonb->'row'->>'id')::uuid and r.job_description = E'  Build things.\n\nVerbatim  '));
select pg_temp.ok('undoing twice is already_undone',
  public.extension_undo(((pg_temp.get('ap'))::jsonb->>'action_id')::uuid)->>'status' = 'already_undone');

-- ---- Undo removes a new item (spec 9) -----------------------------------------------------------
select pg_temp.put('tb', public.extension_save_to_apply('Mu Ext', 'Data Engineer', 'https://mu.example.com/j', 'Mu JD', '2099-04-01')::text);
select pg_temp.put('utb', public.extension_undo(((pg_temp.get('tb'))::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('undo of a to-apply capture is done', pg_temp.get('utb') = 'done', pg_temp.get('utb'));
select pg_temp.ok('the to-apply item and its reminder are soft-deleted, not removed',
  (select t.deleted_at is not null from public.application_reminders t where t.id = ((pg_temp.get('tb'))::jsonb->'row'->>'id')::uuid)
  and exists (select 1 from public.reminders where body = 'Apply: Mu Ext, Data Engineer' and deleted_at is not null)
  and not exists (select 1 from public.reminders where body = 'Apply: Mu Ext, Data Engineer' and deleted_at is null));

-- ---- Mark applied with no to-apply item (spec 7) -------------------------------------------------
select pg_temp.put('new', public.extension_mark_applied(null, 'Eta Ext Inc', 'ML Engineer', 'https://eta.example.com/job', 'Eta JD', null, null, null)::text);
select pg_temp.ok('a new application, today''s logical day, with the description and link',
  (select a.applied_date = public.owner_today() and a.job_description = 'Eta JD' and a.posting_url = 'https://eta.example.com/job'
   from public.applications a where a.id = ((pg_temp.get('new'))::jsonb->'row'->>'id')::uuid), pg_temp.get('new'));

-- ---- A different role at a company with one open to-apply item -----------------------------------
-- The capture found no match, so the new application must not take the other item's
-- description, link or reminder, nor close it.
select pg_temp.put('nu', public.extension_save_to_apply('Nu Ext', 'Backend Engineer', 'https://nu.example.com/be', 'BE JD', '2099-05-01')::text);
select pg_temp.put('nf', public.extension_mark_applied(null, 'Nu Ext', 'Frontend Engineer', 'https://nu.example.com/fe', 'FE JD', null, null, null)::text);
select pg_temp.ok('the new application keeps its own description and link and has no reminder',
  (select a.job_description = 'FE JD' and a.posting_url = 'https://nu.example.com/fe' and a.reminder_id is null
   from public.applications a where a.id = ((pg_temp.get('nf'))::jsonb->'row'->>'id')::uuid)
  and ((pg_temp.get('nf'))::jsonb->>'description_kept')::boolean = false, pg_temp.get('nf'));
select pg_temp.ok('the other role''s to-apply item stays open',
  exists (select 1 from public.open_application_reminders where id = ((pg_temp.get('nu'))::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('the setting is cleared: chat''s company-only rule still applies afterwards',
  coalesce(current_setting('talos.exact_capture', true), '') = '');

-- ---- Any action of a capture undoes the whole capture -----------------------------------------------
select pg_temp.put('child', (select c.action_id::text from public.extension_capture_actions c
  where c.capture_action_id = ((pg_temp.get('nf'))::jsonb->>'action_id')::uuid and c.action_id <> c.capture_action_id limit 1));
select pg_temp.put('uchild', public.extension_undo(pg_temp.get('child')::uuid)->>'status');
select pg_temp.ok('undo by a child action id undoes the whole capture',
  pg_temp.get('uchild') = 'done'
  and (select deleted_at is not null from public.applications where id = ((pg_temp.get('nf'))::jsonb->'row'->>'id')::uuid), pg_temp.get('child'));

-- ---- Reminder (spec 10) ----------------------------------------------------------------------------
select pg_temp.put('r1', public.extension_mark_applied(null, 'Theta Ext', 'SWE', '', '', '2099-01-10', null, null)::text);
select pg_temp.ok('a picked date sets a reminder on the application',
  (pg_temp.get('r1'))::jsonb->>'reminder' = 'set'
  and (select r.due_date = '2099-01-10' and r.body = 'Follow up: Theta Ext, SWE' from public.applications a join public.reminders r on r.id = a.reminder_id
       where a.id = ((pg_temp.get('r1'))::jsonb->'row'->>'id')::uuid), pg_temp.get('r1'));
-- A second capture of the same job with a reminder: the app layer reports "exists", but the
-- database refuses to replace silently too. Exercised through a to-apply item that carries one.
select pg_temp.put('t2', public.extension_save_to_apply('Iota Ext', 'SRE', '', '', '2099-02-01')::text);
select pg_temp.ok('a to-apply item with a date gets an Apply reminder',
  (select r.due_date = '2099-02-01' and r.body = 'Apply: Iota Ext, SRE' from public.application_reminders t join public.reminders r on r.id = t.reminder_id
   where t.id = ((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid));
select pg_temp.put('c', public.extension_mark_applied(((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid, 'Iota Ext', 'SRE', '', '', '2099-03-01', null, null)::text);
select pg_temp.ok('a second reminder date asks before replacing and writes nothing',
  (pg_temp.get('c'))::jsonb->>'status' = 'confirm_reminder'
  and (pg_temp.get('c'))::jsonb->'existing'->>'due_date' = '2099-02-01'
  and exists (select 1 from public.open_application_reminders where id = ((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid)
  and not exists (select 1 from public.applications where company = 'Iota Ext'), pg_temp.get('c'));
-- "Replace" approved for a reminder that was completed meanwhile: nothing is written at all.
select pg_temp.put('t3', public.extension_save_to_apply('Xi Ext', 'QA', '', '', '2099-06-01')::text);
select pg_temp.put('q3', public.extension_mark_applied(((pg_temp.get('t3'))::jsonb->'row'->>'id')::uuid, 'Xi Ext', 'QA', '', '', '2099-07-01', null, null)::text);
update public.reminders set done_at = now() where id = ((pg_temp.get('q3'))::jsonb->'existing'->>'id')::uuid;
select pg_temp.ok('replacing a reminder that is no longer open writes nothing, not even the move',
  public.extension_mark_applied(((pg_temp.get('t3'))::jsonb->'row'->>'id')::uuid, 'Xi Ext', 'QA', '', '', '2099-07-01',
    ((pg_temp.get('q3'))::jsonb->'existing'->>'id')::uuid, '2099-06-01')->>'status' = 'conflict'
  and not exists (select 1 from public.applications where company = 'Xi Ext')
  and not exists (select 1 from public.reminders where body like 'Follow up: Xi Ext%'), pg_temp.get('q3'));

-- "Replace" for a reminder that isn't the one shown, or not at the date shown, asks again.
select pg_temp.ok('a replace approval for a different date is asked again, nothing written',
  public.extension_mark_applied(((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid, 'Iota Ext', 'SRE', '', '', '2099-03-01',
    ((pg_temp.get('c'))::jsonb->'existing'->>'id')::uuid, '2099-01-31')->>'status' = 'confirm_reminder'
  and not exists (select 1 from public.applications where company = 'Iota Ext'));
select pg_temp.put('c2', public.extension_mark_applied(((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid, 'Iota Ext', 'SRE', '', '', '2099-03-01',
  ((pg_temp.get('c'))::jsonb->'existing'->>'id')::uuid, '2099-02-01')::text);
select pg_temp.ok('confirmed, the existing reminder moves to the new date',
  (pg_temp.get('c2'))::jsonb->>'reminder' = 'replaced'
  and (select r.due_date = '2099-03-01' from public.applications a join public.reminders r on r.id = a.reminder_id
       where a.id = ((pg_temp.get('c2'))::jsonb->'row'->>'id')::uuid), pg_temp.get('c2'));
select pg_temp.put('u2', public.extension_undo(((pg_temp.get('c2'))::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('undo of that capture puts the reminder''s date back and reopens the item',
  pg_temp.get('u2') = 'done'
  and (select r.due_date = '2099-02-01' from public.application_reminders t join public.reminders r on r.id = t.reminder_id
       where t.id = ((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid)
  and exists (select 1 from public.open_application_reminders where id = ((pg_temp.get('t2'))::jsonb->'row'->>'id')::uuid));

-- ---- Saving onto a picked to-apply item (20261211143000) ---------------------------------------
select pg_temp.put('pk', public.add_application_reminder('Pick Co', 'SWE', public.owner_today())->'row'->>'id');
select pg_temp.ok('extension_open_to_apply lists open items with id, company, position and noted_date only',
  exists (select 1 from jsonb_array_elements(public.extension_open_to_apply()) e
          where e->>'id' = pg_temp.get('pk') and (select array_agg(k order by k) from jsonb_object_keys(e) k) = '{company,id,noted_date,position}'));
select pg_temp.put('pa', public.extension_attach_to_apply((pg_temp.get('pk'))::uuid, 'https://pick.example.com/1', 'Pick JD', '2099-04-01')::text);
select pg_temp.ok('a save onto the picked item fills its link, description and reminder, and makes no new item',
  (pg_temp.get('pa'))::jsonb->>'status' = 'saved' and (pg_temp.get('pa'))::jsonb->>'reminder' = 'set'
  and (select posting_url = 'https://pick.example.com/1' and job_description = 'Pick JD' and reminder_id is not null
       from public.application_reminders where id = (pg_temp.get('pk'))::uuid)
  and (select count(*) = 1 from public.application_reminders where company = 'Pick Co' and deleted_at is null));
select pg_temp.ok('a second save keeps what is there and writes nothing',
  public.extension_attach_to_apply((pg_temp.get('pk'))::uuid, 'https://other', 'Other JD', null)->>'status' = 'unchanged'
  and (select job_description = 'Pick JD' from public.application_reminders where id = (pg_temp.get('pk'))::uuid));
select pg_temp.put('pu', public.extension_undo(((pg_temp.get('pa'))::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('undo puts the item back as it was',
  pg_temp.get('pu') = 'done'
  and (select posting_url is null and job_description is null and reminder_id is null and deleted_at is null
       from public.application_reminders where id = (pg_temp.get('pk'))::uuid));
select public.dismiss_application_reminder((pg_temp.get('pk'))::uuid);
select pg_temp.ok('a dismissed item is not_found',
  public.extension_attach_to_apply((pg_temp.get('pk'))::uuid, '', 'x', null)->>'status' = 'not_found');
select pg_temp.ok('anon cannot list or save onto to-apply items',
  not has_function_privilege('anon', 'public.extension_open_to_apply()', 'execute')
  and not has_function_privilege('anon', 'public.extension_attach_to_apply(uuid, text, text, date, text)', 'execute'));

-- ---- Undo scope and all-or-nothing --------------------------------------------------------------
select pg_temp.ok('extension_undo refuses an action that is not the extension''s',
  public.extension_undo((public.save_application('Kappa', 'SWE', '2099-01-01', 'Applied', null, 'add_application')->>'action_id')::uuid)->>'status' = 'not_extension');
-- Edited in TALOS after the capture: Undo must not clobber it, and must not half-undo.
select public.update_application(((pg_temp.get('new'))::jsonb->'row'->>'id')::uuid, 'Eta Ext Inc', 'ML Engineer', public.owner_today(), 'Interview', null);
select pg_temp.ok('undo after a later edit is a conflict',
  public.extension_undo(((pg_temp.get('new'))::jsonb->>'action_id')::uuid)->>'status' = 'conflict');
select pg_temp.ok('and nothing of the capture was undone',
  (select deleted_at is null and job_description = 'Eta JD' and posting_url = 'https://eta.example.com/job' and status = 'Interview'
   from public.applications where id = ((pg_temp.get('new'))::jsonb->'row'->>'id')::uuid)
  and (select bool_and(a.undone_at is null) from public.actions a join public.extension_capture_actions c on c.action_id = a.id
       where c.capture_action_id = ((pg_temp.get('new'))::jsonb->>'action_id')::uuid));

-- ---- Older actions still undo after the new columns (backfill) ----------------------------------
select pg_temp.ok('an application action logged by chat still undoes',
  public.undo_action((public.save_application('Lambda', 'SWE', '2099-01-01', 'Applied', null, 'add_application')->>'action_id')::uuid)->>'status' = 'done');

select id, ok, detail from _t order by n;
