-- Recruiting 9F (20261224220000_contacts): contacts, their links to opportunities, dated
-- conversations and a follow-up that is an ordinary reminder. One contact on two jobs, a second
-- live link refused, a link to a saved role surviving applying, set → complete leaving no next
-- action, remove dismissing the open follow-up with one Undo for both, archive leaving it open,
-- and another user seeing and writing none of it.
--
-- PASSES ONLY ONCE THE OWNER APPLIES THE MIGRATION. Until then this file fails (there is no
-- add_contact). Before then, scripts/check-contacts.mjs checks the same on a local copy.
--
-- Works as two logins created inside the transaction, so it reads only their own rows and
-- never the owner's.

select pg_temp.put('a', gen_random_uuid()::text);
select pg_temp.put('b', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role) values
  (pg_temp.get('a')::uuid, 'ctc-a@example.invalid', 'authenticated', 'authenticated'),
  (pg_temp.get('b')::uuid, 'ctc-b@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);

select pg_temp.put('saved', public.add_application_reminder('ZZ Clinic', 'Receptionist', '2026-12-10')->'row'->>'id');
select pg_temp.put('app', public.save_application('ZZ School', 'Aide', '2026-12-11', 'Applied', null)->'row'->>'id');
select pg_temp.put('other_rem', public.add_reminder('ZZ unrelated', '2027-01-10', '2026-12-24')->'row'->>'id');

select pg_temp.put('c', public.add_contact(' ZZ Sam ', p_organization => 'ZZ Clinic', p_kind => 'recruiter')->'row'->>'id');
select pg_temp.ok('a contact is added, trimmed',
  (select name = 'ZZ Sam' and kind = 'recruiter' and role is null from public.contacts where id = pg_temp.get('c')::uuid));
select pg_temp.ok('a contact without a name is refused',
  public.add_contact('   ')->>'status' = 'invalid');

select pg_temp.put('l1', public.link_contact_opportunity(pg_temp.get('c')::uuid, pg_temp.get('saved')::uuid)->'row'->>'id');
select pg_temp.put('l2', public.link_contact_opportunity(pg_temp.get('c')::uuid, pg_temp.get('app')::uuid)->'row'->>'id');
select pg_temp.ok('one contact links to two opportunities',
  (select count(*) = 2 from public.contact_opportunities where contact_id = pg_temp.get('c')::uuid and deleted_at is null));
select pg_temp.ok('a second live link to the same opportunity is already_linked',
  public.link_contact_opportunity(pg_temp.get('c')::uuid, pg_temp.get('saved')::uuid)->>'status' = 'already_linked');

select pg_temp.put('applied', public.apply_application_reminder(pg_temp.get('saved')::uuid, '2026-12-12')->'row'->>'id');
select pg_temp.ok('the link to the saved role is found from the application after applying',
  (select count(*) = 1 and min(id::text) = pg_temp.get('l1') from public.list_opportunity_contacts(pg_temp.get('applied')::uuid)));

select pg_temp.put('i', public.add_contact_interaction(pg_temp.get('c')::uuid, '2026-12-15', 'call', 'ZZ talked')->'row'->>'id');
select pg_temp.put('i_undo', public.undo_action((select id from public.actions where row_id = pg_temp.get('i')::uuid order by created_at desc limit 1))->>'status');
select pg_temp.ok('Undo of a logged conversation soft-deletes it',
  pg_temp.get('i_undo') = 'done' and (select deleted_at is not null from public.contact_interactions where id = pg_temp.get('i')::uuid));

select pg_temp.put('f', public.set_contact_follow_up(pg_temp.get('c')::uuid, 'ZZ thank-you', '2026-12-28', '2026-12-24')::text);
select pg_temp.put('f_rem', (pg_temp.get('f')::jsonb)->'reminder'->>'id');
select pg_temp.ok('the follow-up is an open reminder the contact points at',
  (select reminder_id::text = pg_temp.get('f_rem') from public.contacts where id = pg_temp.get('c')::uuid)
  and exists (select 1 from public.open_reminders where id::text = pg_temp.get('f_rem')));

select public.complete_reminder(pg_temp.get('f_rem')::uuid);
select pg_temp.ok('completing it leaves no next action and the other reminder untouched',
  not exists (select 1 from public.contacts c join public.reminders r on r.id = c.reminder_id
              where c.id = pg_temp.get('c')::uuid and r.done_at is null and r.deleted_at is null)
  and (select done_at is null and deleted_at is null from public.reminders where id = pg_temp.get('other_rem')::uuid));

select pg_temp.put('f2_rem', public.set_contact_follow_up(pg_temp.get('c')::uuid, 'ZZ check in', null, '2026-12-24')->'reminder'->>'id');
select public.archive_contact(pg_temp.get('c')::uuid);
select pg_temp.ok('archiving leaves the follow-up open',
  exists (select 1 from public.open_reminders where id::text = pg_temp.get('f2_rem')));
select public.archive_contact(pg_temp.get('c')::uuid, false);

select pg_temp.put('rm', public.remove_contact(pg_temp.get('c')::uuid)::text);
select pg_temp.ok('removing the contact dismisses its open follow-up',
  (select deleted_at is not null from public.reminders where id = pg_temp.get('f2_rem')::uuid)
  and (select deleted_at is not null from public.contacts where id = pg_temp.get('c')::uuid));
select pg_temp.put('rm_undo', public.undo_actions(
  array(select x::uuid from jsonb_array_elements_text((pg_temp.get('rm')::jsonb)->'action_ids') with ordinality t(x, n) order by n desc),
  ((pg_temp.get('rm')::jsonb)->>'action_id')::uuid)->>'status');
select pg_temp.ok('one Undo restores the contact and the reminder',
  pg_temp.get('rm_undo') = 'done'
  and (select deleted_at is null from public.contacts where id = pg_temp.get('c')::uuid)
  and (select deleted_at is null and done_at is null from public.reminders where id = pg_temp.get('f2_rem')::uuid));

-- ---- A job's own next action (9F-06) ----------------------------------------------------------
select pg_temp.put('job_rem', public.add_reminder('ZZ send portfolio', '2027-01-02', '2026-12-24')->'row'->>'id');
select public.extension_link_job('application', pg_temp.get('app')::uuid, null, pg_temp.get('job_rem')::uuid, 'manual');
select pg_temp.put('job_before', (select to_jsonb(r) from public.reminders r where id = pg_temp.get('job_rem')::uuid)::text);
select pg_temp.put('k', public.add_contact('ZZ Kim')->'row'->>'id');
select pg_temp.put('k_rem', public.set_contact_follow_up(pg_temp.get('k')::uuid, 'ZZ thank Kim', null, '2026-12-24')->'reminder'->>'id');
select public.complete_reminder(pg_temp.get('k_rem')::uuid);
select public.set_contact_follow_up(pg_temp.get('k')::uuid, 'ZZ ask Kim', null, '2026-12-24');
select public.clear_contact_follow_up(pg_temp.get('k')::uuid);
select public.remove_contact(pg_temp.get('k')::uuid);
select pg_temp.ok('a contact''s follow-up writes leave the job''s next action as it was',
  (select to_jsonb(r)::text from public.reminders r where id = pg_temp.get('job_rem')::uuid) = pg_temp.get('job_before')
  and (select reminder_id::text from public.applications where id = pg_temp.get('app')::uuid) = pg_temp.get('job_rem'));

-- ---- Another user --------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('b'), 'role', 'authenticated')::text, true);
select pg_temp.put('b_app', public.save_application('ZZ Bistro', 'Cook', '2026-12-11', 'Applied', null)->'row'->>'id');
select pg_temp.ok('another user reads no contact rows',
  not exists (select 1 from public.contacts where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.contact_opportunities where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.contact_interactions where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.list_opportunity_contacts(pg_temp.get('app')::uuid)));
select pg_temp.ok('another user''s writes on them are not_found',
  public.update_contact(pg_temp.get('c')::uuid, 'x', null, null, null, null, null, null, null)->>'status' = 'not_found'
  and public.remove_contact(pg_temp.get('c')::uuid)->>'status' = 'not_found'
  and public.set_contact_follow_up(pg_temp.get('c')::uuid, 'x', null, '2026-12-24')->>'status' = 'not_found'
  and public.link_contact_opportunity(pg_temp.get('c')::uuid, pg_temp.get('b_app')::uuid)->>'status' = 'not_found'
  and public.unlink_contact_opportunity(pg_temp.get('l2')::uuid)->>'status' = 'not_found'
  and public.add_contact_interaction(pg_temp.get('c')::uuid, '2026-12-24', 'call')->>'status' = 'not_found');
select pg_temp.ok('another user can''t insert a link onto someone else''s contact',
  pg_temp.err(format('insert into public.contact_opportunities (contact_id, opportunity_id) values (%L, %L)',
                     pg_temp.get('c'), pg_temp.get('b_app'))) is not null);

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);
select pg_temp.ok('the first user can''t link to the other user''s job',
  public.link_contact_opportunity(pg_temp.get('c')::uuid, pg_temp.get('b_app')::uuid)->>'status' = 'not_found');
