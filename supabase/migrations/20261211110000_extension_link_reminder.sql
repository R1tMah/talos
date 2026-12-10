-- The extension can link a job to a reminder that already exists, instead of making a new one
-- from a date. p_link_reminder_id comes last on both capture functions, so existing calls keep
-- working; with it, p_remind_on is ignored. Linking writes only the job's reminder_id (through
-- extension_link_job, logged), so the capture's Undo unlinks it and the reminder itself is never
-- changed. Mark applied asks first (confirm_reminder, now with the reminder's text) when the job
-- already points at a different open reminder; "Replace" sends that reminder back as
-- p_replace_reminder_id, as it does for a date.
--
-- Definitions copied from 20261201100000_extension.sql (no later migration redefines them),
-- with only the link added. The argument lists change, so the old signatures are dropped.

-- The caller's open reminders (not done, not dismissed), soonest due first, for the popup's
-- picker. Only id, text and dates leave the database.
create function public.extension_open_reminders()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'due_date', r.due_date)
                            order by r.due_date nulls last, r.created_at desc), '[]'::jsonb)
  from (select * from public.reminders
        where user_id = (select public.default_user_id()) and deleted_at is null and done_at is null
        order by due_date nulls last, created_at desc
        limit 100) r
$$;

-- p_id when it's one of the caller's open reminders, else null.
create function public.extension_open_reminder(p_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select r.id from public.reminders r
  where r.id = p_id and r.user_id = (select public.default_user_id()) and r.deleted_at is null and r.done_at is null
$$;

drop function public.extension_save_to_apply(text, text, text, text, date, text);
drop function public.extension_mark_applied(uuid, text, text, text, text, date, uuid, date, text);

create function public.extension_save_to_apply(p_company text, p_position text, p_url text, p_jd text,
                                               p_remind_on date default null, p_tool text default 'extension',
                                               p_link_reminder_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.owner_today();
  v_seen uuid[] := public.extension_new_actions('{}', p_tool);
  v_out jsonb;
  v_step jsonb;
  v_id uuid;
  v_first uuid;
  v_rem uuid;
begin
  begin
    v_out := public.add_application_reminder(p_company, p_position, v_today, p_tool);
    if v_out->>'status' <> 'saved' then
      return jsonb_build_object('status', coalesce(v_out->>'status', 'failed'));
    end if;
    v_id := (v_out->'row'->>'id')::uuid;
    v_first := (v_out->>'action_id')::uuid;

    if coalesce(p_jd, '') <> '' then
      v_step := public.set_reminder_job_description(v_id, p_jd, p_tool);
      if v_step->>'status' <> 'saved' then
        v_out := jsonb_build_object('status', 'invalid', 'detail', v_step->>'detail');
        raise exception using errcode = 'TX001';
      end if;
    end if;

    if p_link_reminder_id is not null then
      v_rem := public.extension_open_reminder(p_link_reminder_id);
      if v_rem is null then
        v_out := jsonb_build_object('status', 'conflict');
        raise exception using errcode = 'TX001';
      end if;
    elsif p_remind_on is not null then
      v_step := public.add_reminder('Apply: ' || btrim(p_company) || ', ' || btrim(p_position), p_remind_on, v_today, p_tool);
      v_rem := (v_step->'row'->>'id')::uuid;
    end if;

    perform public.extension_link_job('to_apply', v_id, nullif(btrim(coalesce(p_url, '')), ''), v_rem, p_tool);
    insert into public.extension_capture_actions (action_id, capture_action_id)
    select x, v_first from unnest(public.extension_new_actions(v_seen, p_tool)) x;
  exception when sqlstate 'TX001' then
    return v_out;
  end;

  return jsonb_build_object('status', 'saved', 'action_id', v_first, 'reminder_set', v_rem is not null and p_link_reminder_id is null,
    'reminder_linked', p_link_reminder_id is not null,
    'row', jsonb_build_object('kind', 'to_apply', 'id', v_id, 'company', v_out->'row'->>'company', 'position', v_out->'row'->>'position'));
end;
$$;


create function public.extension_mark_applied(p_reminder_id uuid, p_company text, p_position text, p_url text, p_jd text,
                                              p_remind_on date default null, p_replace_reminder_id uuid default null,
                                              p_replace_due date default null, p_tool text default 'extension',
                                              p_link_reminder_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.owner_today();
  v_seen uuid[] := public.extension_new_actions('{}', p_tool);
  v_out jsonb;
  v_step jsonb;
  v_app public.applications;
  v_first uuid;
  v_kept boolean := false;
  v_old public.reminders;
  v_rem uuid;
  v_reminder text := 'none';
  v_link uuid;
begin
  begin
    if p_reminder_id is not null then
      v_out := public.apply_application_reminder(p_reminder_id, v_today, null, p_tool);
    else
      perform set_config('talos.exact_capture', 'on', true);
      v_out := public.save_application(btrim(p_company), btrim(p_position), v_today, 'Applied', null, p_tool);
      perform set_config('talos.exact_capture', '', true);
    end if;
    if v_out->>'status' <> 'saved' then
      return jsonb_build_object('status', coalesce(v_out->>'status', 'failed'));
    end if;
    v_first := (v_out->>'action_id')::uuid;
    select * into v_app from public.applications where id = (v_out->'row'->>'id')::uuid;

    if coalesce(p_jd, '') <> '' then
      if btrim(coalesce(v_app.job_description, '')) = '' then
        v_step := public.set_job_description(v_app.id, p_jd, p_tool);
        if v_step->>'status' <> 'saved' then
          v_out := jsonb_build_object('status', 'invalid', 'detail', v_step->>'detail');
          raise exception using errcode = 'TX001';
        end if;
      else
        v_kept := v_app.job_description is distinct from p_jd;
      end if;
    end if;

    if p_link_reminder_id is not null then
      v_link := public.extension_open_reminder(p_link_reminder_id);
      if v_link is null then
        v_out := jsonb_build_object('status', 'conflict');
        raise exception using errcode = 'TX002';
      end if;
      select r.* into v_old from public.reminders r
      where r.id = v_app.reminder_id and r.deleted_at is null and r.done_at is null;
      if v_old.id = v_link then
        v_reminder := 'unchanged';
      elsif v_old.id is not null and p_replace_reminder_id is distinct from v_old.id then
        v_out := jsonb_build_object('status', 'confirm_reminder', 'existing', jsonb_build_object('id', v_old.id, 'due_date', v_old.due_date, 'body', v_old.body));
        raise exception using errcode = 'TX002';
      else
        v_rem := v_link;
        v_reminder := 'linked';
      end if;
    elsif p_remind_on is not null then
      select r.* into v_old from public.reminders r
      where r.id = v_app.reminder_id and r.deleted_at is null and r.done_at is null;
      if v_old.id is null and p_replace_reminder_id is not null then
        -- "Replace" was approved for a reminder that's no longer open (done or dismissed since):
        -- nothing is written, not even the move to applied.
        v_out := jsonb_build_object('status', 'conflict');
        raise exception using errcode = 'TX002';
      elsif v_old.id is not null and v_old.due_date is not distinct from p_remind_on then
        v_reminder := 'unchanged';
      elsif v_old.id is not null
            and (p_replace_reminder_id is distinct from v_old.id or p_replace_due is distinct from v_old.due_date) then
        v_out := jsonb_build_object('status', 'confirm_reminder', 'existing', jsonb_build_object('id', v_old.id, 'due_date', v_old.due_date));
        raise exception using errcode = 'TX002';
      elsif v_old.id is not null then
        perform public.update_reminder(v_old.id, v_old.body, p_remind_on, p_tool, v_old.surface_date);
        v_reminder := 'replaced';
      else
        v_step := public.add_reminder('Follow up: ' || v_app.company || ', ' || v_app.position, p_remind_on, v_today, p_tool);
        v_rem := (v_step->'row'->>'id')::uuid;
        v_reminder := 'set';
      end if;
    end if;

    perform public.extension_link_job('application', v_app.id,
      case when v_app.posting_url is null then nullif(btrim(coalesce(p_url, '')), '') end, v_rem, p_tool);
    insert into public.extension_capture_actions (action_id, capture_action_id)
    select x, v_first from unnest(public.extension_new_actions(v_seen, p_tool)) x;
  exception when sqlstate 'TX001' or sqlstate 'TX002' then
    return v_out;
  end;

  return jsonb_build_object('status', 'saved', 'action_id', v_first, 'description_kept', v_kept, 'reminder', v_reminder,
    'from_to_apply', p_reminder_id is not null,
    'row', jsonb_build_object('kind', 'application', 'id', v_app.id, 'company', v_app.company, 'position', v_app.position,
                              'applied_date', v_app.applied_date));
end;
$$;


revoke execute on function
  public.extension_open_reminders(),
  public.extension_open_reminder(uuid),
  public.extension_save_to_apply(text, text, text, text, date, text, uuid),
  public.extension_mark_applied(uuid, text, text, text, text, date, uuid, date, text, uuid)
from public, anon;

grant execute on function
  public.extension_open_reminders(),
  public.extension_open_reminder(uuid),
  public.extension_save_to_apply(text, text, text, text, date, text, uuid),
  public.extension_mark_applied(uuid, text, text, text, text, date, uuid, date, text, uuid)
to authenticated, service_role;
