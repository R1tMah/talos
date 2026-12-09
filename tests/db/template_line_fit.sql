-- Resume Studio's line-fit calibration (20261208200000_template_line_fit): set_resume_template_line_fit
-- validates, logs an action Undo can replay, and is a no-op when unchanged. Fails until that
-- migration is applied. The template is named "Zz" so it can't meet a real one; it all rolls back.

with x as (insert into public.resume_templates (name) values ('Zz Fit') returning id)
select pg_temp.put('tpl', (select id::text from x));

select pg_temp.ok('a new template has no calibration',
  (select line_fit is null from public.resume_templates where id = pg_temp.get('tpl')::uuid));

select pg_temp.put('actions0', (select count(*)::text from public.actions));
select pg_temp.put('s1', public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"min": 512.5}')::text);
select pg_temp.ok('setting a calibration saves it and logs one action',
  pg_temp.get('s1')::jsonb->>'status' = 'saved' and pg_temp.get('s1')::jsonb->>'action_id' is not null
  and (select line_fit = '{"min": 512.5}'::jsonb from public.resume_templates where id = pg_temp.get('tpl')::uuid)
  and (select count(*) from public.actions) - pg_temp.get('actions0')::bigint = 1,
  pg_temp.get('s1'));

select pg_temp.ok('the same value again changes nothing and logs nothing',
  public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"min": 512.5}')->'action_id' = 'null'::jsonb
  and (select count(*) from public.actions) - pg_temp.get('actions0')::bigint = 1);

select pg_temp.put('s2', public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"min": 512.5, "max": 520}')::text);
select pg_temp.put('s2u', public.undo_action((pg_temp.get('s2')::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('Undo puts the previous calibration back',
  pg_temp.get('s2u') = 'done'
  and (select line_fit = '{"min": 512.5}'::jsonb from public.resume_templates where id = pg_temp.get('tpl')::uuid),
  pg_temp.get('s2u'));

-- Written first: a statement doesn't see what a function it calls wrote.
select pg_temp.put('s3', public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, null)->>'status');
select pg_temp.ok('null clears it',
  pg_temp.get('s3') = 'saved'
  and (select line_fit is null from public.resume_templates where id = pg_temp.get('tpl')::uuid));

select pg_temp.ok('an unknown key, a string, an out-of-range width or min above max is refused',
  public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"width": 500}')->>'status' = 'invalid'
  and public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"min": "500"}')->>'status' = 'invalid'
  and public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"min": 5}')->>'status' = 'invalid'
  and public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"max": "abc"}')->>'status' = 'invalid'
  and public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '{"min": 520, "max": 510}')->>'status' = 'invalid'
  and public.set_resume_template_line_fit(pg_temp.get('tpl')::uuid, '[1]')->>'status' = 'invalid');

select pg_temp.ok('a missing template is not_found',
  public.set_resume_template_line_fit(gen_random_uuid(), '{"min": 512}')->>'status' = 'not_found');

select pg_temp.ok('every logged template row carries line_fit, so older Undo still works',
  not exists (select 1 from public.actions
              where table_name = 'resume_templates'
                and ((after is not null and not after ? 'line_fit') or (before is not null and not before ? 'line_fit'))));
