-- The extension saves a job onto a to-apply item the owner picks, instead of matching one by
-- link or company and role. Mark applied already takes an item (extension_mark_applied's
-- p_reminder_id); this adds the list to pick from and "Add to to-apply" onto a picked item.
-- Both run as the token's user (phase 2), so RLS and auth.uid() scope them.
--
-- The general-reminder link from 20261211110000 (extension_open_reminders, p_link_reminder_id)
-- stays in the database but the extension no longer uses it.

-- The caller's open to-apply items, newest first: id, company, role and the day noted only.
create function public.extension_open_to_apply()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'company', o.company, 'position', o.position, 'noted_date', o.noted_date)
                            order by o.created_at desc), '[]'::jsonb)
  from (select * from public.open_application_reminders order by created_at desc limit 200) o
$$;

-- Saves the preview onto one open to-apply item, in one transaction with one action_id for
-- Undo (extension_undo). Like Mark applied, the link and job description fill in only what's
-- empty; a description already there is kept (description_kept). A picked date sets a reminder
-- only when the item has no open one ('set'); the same date is 'unchanged'; a different open
-- one is left alone ('not_set', change it in TALOS). Nothing to write is 'unchanged' with no
-- action. An item that isn't open (applied, dismissed, gone) is 'not_found'.
create function public.extension_attach_to_apply(p_id uuid, p_url text, p_jd text, p_remind_on date default null,
                                                 p_tool text default 'extension')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_seen uuid[] := public.extension_new_actions('{}', p_tool);
  v_item public.application_reminders;
  v_old public.reminders;
  v_step jsonb;
  v_rem uuid;
  v_reminder text := 'none';
  v_kept boolean := false;
  v_new uuid[];
  v_first uuid;
begin
  select r.* into v_item from public.application_reminders r
  where r.id = p_id and r.deleted_at is null
    and not exists (select 1 from public.applications a where a.id = r.application_id and a.deleted_at is null)
  for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if coalesce(p_jd, '') <> '' then
    if btrim(coalesce(v_item.job_description, '')) = '' then
      v_step := public.set_reminder_job_description(v_item.id, p_jd, p_tool);
      if v_step->>'status' <> 'saved' then
        return jsonb_build_object('status', 'invalid', 'detail', v_step->>'detail');
      end if;
    else
      v_kept := v_item.job_description is distinct from p_jd;
    end if;
  end if;

  if p_remind_on is not null then
    select r.* into v_old from public.reminders r
    where r.id = v_item.reminder_id and r.deleted_at is null and r.done_at is null;
    if v_old.id is null then
      v_step := public.add_reminder('Apply: ' || v_item.company || ', ' || v_item.position, p_remind_on, public.owner_today(), p_tool);
      v_rem := (v_step->'row'->>'id')::uuid;
      v_reminder := 'set';
    elsif v_old.due_date is not distinct from p_remind_on then
      v_reminder := 'unchanged';
    else
      v_reminder := 'not_set';
    end if;
  end if;

  perform public.extension_link_job('to_apply', v_item.id,
    case when v_item.posting_url is null then nullif(btrim(coalesce(p_url, '')), '') end, v_rem, p_tool);

  v_new := public.extension_new_actions(v_seen, p_tool);
  if cardinality(v_new) > 0 then
    v_first := v_new[1];
    insert into public.extension_capture_actions (action_id, capture_action_id)
    select x, v_first from unnest(v_new) x;
  end if;

  return jsonb_build_object('status', case when v_first is null then 'unchanged' else 'saved' end,
    'action_id', v_first, 'description_kept', v_kept, 'reminder', v_reminder,
    'row', jsonb_build_object('kind', 'to_apply', 'id', v_item.id, 'company', v_item.company, 'position', v_item.position));
end;
$$;

revoke execute on function
  public.extension_open_to_apply(),
  public.extension_attach_to_apply(uuid, text, text, date, text)
from public, anon;

grant execute on function
  public.extension_open_to_apply(),
  public.extension_attach_to_apply(uuid, text, text, date, text)
to authenticated, service_role;
