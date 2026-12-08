-- The apply flow: a new role in one step from the Applications tab, and every detail of a job
-- editable from its page.
--
-- add_job: the + sheet's one write. A role not applied to yet is a to-apply item (the same
-- record the extension's "Add to to-apply" makes); one already applied to is an application.
-- Either way the job description and the posting's link go in with it, as one actions row, so
-- one Undo takes the whole thing back.
--
-- update_application_reminder: a to-apply item's company, position, date noted and link.
-- set_application_link: an application's link (its other fields stay with update_application).
--
-- Links follow the column's check (http or https, at most 2,048 characters); '' clears one.
-- Each function returns jsonb { status, row, action_id } and logs for Undo, as the rest do.

create function public.add_job(
  p_company text, p_position text, p_url text, p_jd text, p_date date,
  p_applied boolean default false, p_status text default null, p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_company text := btrim(coalesce(p_company, ''));
  v_position text := btrim(coalesce(p_position, ''));
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_jd text := nullif(coalesce(p_jd, ''), '');
  v_existing record;
  v_app public.applications;
  v_rem public.application_reminders;
  v_action uuid;
begin
  if v_company = '' or v_position = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Company and position are required.');
  end if;
  if p_date is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Date is required.');
  end if;
  if v_url is not null and (length(v_url) > 2048 or v_url !~* '^https?://') then
    return jsonb_build_object('status', 'invalid', 'detail', 'The link must start with http:// or https://.');
  end if;
  if length(v_jd) > 200000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Job description is over 200,000 characters.');
  end if;

  if p_applied then
    insert into public.applications (company, position, applied_date, status, posting_url, job_description, job_description_updated_at)
    values (v_company, v_position, p_date, coalesce(nullif(btrim(coalesce(p_status, '')), ''), public.application_status_name('Applied')),
            v_url, v_jd, case when v_jd is not null then now() end)
    returning * into v_app;

    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'applications', v_app.id, null, to_jsonb(v_app))
    returning id into v_action;
    return jsonb_build_object('status', 'saved', 'kind', 'application', 'row', to_jsonb(v_app), 'action_id', v_action);
  end if;

  -- As add_application_reminder: an open item for the same company and position is that job.
  select * into v_existing from public.open_application_reminders
  where lower(company) = lower(v_company) and lower(position) = lower(v_position);
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  insert into public.application_reminders (noted_date, company, position, posting_url, job_description, job_description_updated_at)
  values (p_date, v_company, v_position, v_url, v_jd, case when v_jd is not null then now() end)
  returning * into v_rem;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_reminders', v_rem.id, null, to_jsonb(v_rem))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'kind', 'reminder', 'row', to_jsonb(v_rem), 'action_id', v_action);
end;
$$;

-- An applied item is edited as its application (as set_reminder_job_description refuses).
-- Unchanged is a no-op with no actions row.
create function public.update_application_reminder(
  p_id uuid, p_company text, p_position text, p_noted_date date, p_url text, p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_company text := btrim(coalesce(p_company, ''));
  v_position text := btrim(coalesce(p_position, ''));
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_before public.application_reminders;
  v_row public.application_reminders;
  v_existing record;
  v_action uuid;
begin
  if v_company = '' or v_position = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Company and position are required.');
  end if;
  if p_noted_date is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Date is required.');
  end if;
  if v_url is not null and (length(v_url) > 2048 or v_url !~* '^https?://') then
    return jsonb_build_object('status', 'invalid', 'detail', 'The link must start with http:// or https://.');
  end if;

  select * into v_before from public.application_reminders where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.application_id is not null
     and exists (select 1 from public.applications where id = v_before.application_id and deleted_at is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Already applied: edit the application.');
  end if;
  if v_before.company = v_company and v_before.position = v_position and v_before.noted_date = p_noted_date
     and v_before.posting_url is not distinct from v_url then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  select * into v_existing from public.open_application_reminders
  where id <> p_id and lower(company) = lower(v_company) and lower(position) = lower(v_position);
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  update public.application_reminders
  set company = v_company, position = v_position, noted_date = p_noted_date, posting_url = v_url
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_reminders', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.set_application_link(p_id uuid, p_url text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_before public.applications;
  v_row public.applications;
  v_action uuid;
begin
  if v_url is not null and (length(v_url) > 2048 or v_url !~* '^https?://') then
    return jsonb_build_object('status', 'invalid', 'detail', 'The link must start with http:// or https://.');
  end if;

  select * into v_before from public.applications where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.posting_url is not distinct from v_url then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.applications set posting_url = v_url where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'applications', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function
  public.add_job(text, text, text, text, date, boolean, text, text),
  public.update_application_reminder(uuid, text, text, date, text, text),
  public.set_application_link(uuid, text, text)
from public, anon;

grant execute on function
  public.add_job(text, text, text, text, date, boolean, text, text),
  public.update_application_reminder(uuid, text, text, date, text, text),
  public.set_application_link(uuid, text, text)
to authenticated;
