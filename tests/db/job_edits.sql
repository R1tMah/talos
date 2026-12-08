-- The apply flow's writes (20261208190000_job_edits): add_job, update_application_reminder
-- and set_application_link, each one Undo.

-- A role not applied to yet: a to-apply item with its link and job description.
select pg_temp.put('new', public.add_job(' Zz Flow Co ', ' Backend Engineer ', ' https://jobs.example.com/1 ', 'Build things.', '2099-10-01')::text);
select pg_temp.ok('add_job saves a to-apply item',
  (pg_temp.get('new'))::jsonb->>'status' = 'saved' and (pg_temp.get('new'))::jsonb->>'kind' = 'reminder');
select pg_temp.put('rem', (pg_temp.get('new'))::jsonb->'row'->>'id');
select pg_temp.ok('trimmed, with its link and job description',
  exists (select 1 from public.application_reminders where id = pg_temp.get('rem')::uuid and company = 'Zz Flow Co'
          and position = 'Backend Engineer' and posting_url = 'https://jobs.example.com/1' and job_description = 'Build things.'
          and job_description_updated_at is not null));
select pg_temp.ok('it is open', exists (select 1 from public.open_application_reminders where id = pg_temp.get('rem')::uuid));

select pg_temp.ok('the same role again is a conflict naming it',
  (select out->>'status' = 'conflict' and out->'existing'->>'id' = pg_temp.get('rem')
   from (select public.add_job('zz flow co', 'backend engineer', null, null, '2099-10-01') as out) x));
select pg_temp.ok('a link without http is refused',
  public.add_job('Zz Flow Co', 'Other', 'jobs.example.com', null, '2099-10-01')->>'status' = 'invalid');
select pg_temp.ok('a blank company is refused', public.add_job('  ', 'Other', null, null, '2099-10-01')->>'status' = 'invalid');

-- Editing it.
select pg_temp.put('edit', public.update_application_reminder(pg_temp.get('rem')::uuid, 'Zz Flow Co', 'Platform Engineer', '2099-10-02', '')::text);
select pg_temp.ok('update_application_reminder saves position, date and a cleared link',
  exists (select 1 from public.application_reminders where id = pg_temp.get('rem')::uuid and position = 'Platform Engineer'
          and noted_date = '2099-10-02' and posting_url is null));
select pg_temp.ok('unchanged is no action',
  public.update_application_reminder(pg_temp.get('rem')::uuid, 'Zz Flow Co', 'Platform Engineer', '2099-10-02', null)->>'action_id' is null);
select public.add_job('Zz Flow Co', 'Data Engineer', null, null, '2099-10-01');
select pg_temp.ok('renaming onto another open item is a conflict',
  public.update_application_reminder(pg_temp.get('rem')::uuid, 'Zz Flow Co', 'data engineer', '2099-10-02', null)->>'status' = 'conflict');
select public.undo_action(((pg_temp.get('edit'))::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo puts the edit back',
  exists (select 1 from public.application_reminders where id = pg_temp.get('rem')::uuid and position = 'Backend Engineer'
          and posting_url = 'https://jobs.example.com/1'));

-- Applying it: the application takes the link and job description, and the item can't be edited.
select pg_temp.put('app', public.apply_application_reminder(pg_temp.get('rem')::uuid, '2099-10-03', null)::text);
select pg_temp.ok('the application took the link and job description',
  exists (select 1 from public.applications where id = ((pg_temp.get('app'))::jsonb->'row'->>'id')::uuid
          and posting_url = 'https://jobs.example.com/1' and job_description = 'Build things.'));
select pg_temp.ok('an applied item is edited as its application',
  public.update_application_reminder(pg_temp.get('rem')::uuid, 'Zz Flow Co', 'X', '2099-10-02', null)->>'status' = 'invalid');

-- The application's link.
select pg_temp.put('link', public.set_application_link(((pg_temp.get('app'))::jsonb->'row'->>'id')::uuid, 'https://jobs.example.com/2')::text);
select pg_temp.ok('set_application_link saves it',
  exists (select 1 from public.applications where id = ((pg_temp.get('app'))::jsonb->'row'->>'id')::uuid and posting_url = 'https://jobs.example.com/2'));
select pg_temp.ok('a bad link is refused',
  public.set_application_link(((pg_temp.get('app'))::jsonb->'row'->>'id')::uuid, 'ftp://x')->>'status' = 'invalid');
select public.undo_action(((pg_temp.get('link'))::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo puts the link back',
  exists (select 1 from public.applications where id = ((pg_temp.get('app'))::jsonb->'row'->>'id')::uuid and posting_url = 'https://jobs.example.com/1'));

-- Already applied: an application straight away, in the given status, closing nothing else.
select pg_temp.put('applied', public.add_job('Zz Sent Co', 'SRE', null, 'Run things.', '2099-10-04', true, 'Interview')::text);
select pg_temp.ok('add_job with applied makes an application',
  (pg_temp.get('applied'))::jsonb->>'kind' = 'application'
  and exists (select 1 from public.applications where id = ((pg_temp.get('applied'))::jsonb->'row'->>'id')::uuid
              and status = 'Interview' and job_description = 'Run things.' and applied_date = '2099-10-04'));
select public.undo_action(((pg_temp.get('applied'))::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo removes it',
  exists (select 1 from public.applications where id = ((pg_temp.get('applied'))::jsonb->'row'->>'id')::uuid and deleted_at is not null));
