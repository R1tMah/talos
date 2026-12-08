-- The hour the End-of-day button appears in Chat, the owner's to set (Settings > End of day).
-- It stays up until the app's 4 AM day change, which this doesn't touch.
--
-- 17 to 23: a whole evening hour. Before 5 PM it isn't the end of the day, and the button's
-- window runs from this hour to 4 AM, so midnight or later would mean a window that starts
-- after the day it closes has begun. The owner can also update settings directly
-- (owner_all), so the check is on the column, not only in update_settings.

alter table public.settings
  add column eod_from_hour smallint not null default 22
  constraint settings_eod_from_hour_check check (eod_from_hour between 17 and 23);

-- update_settings, as in 20261017034856_settings_writes.sql, plus eod_from_hour. A bad hour
-- comes back as 'invalid' with words the app shows, rather than an exception.
create or replace function public.update_settings(p_changes jsonb, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.settings;
  v_row public.settings;
  v_key text;
  v_hour jsonb := p_changes->'eod_from_hour';
begin
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('rest_seconds', 'context_blurb', 'confidence_threshold', 'timezone', 'eod_from_hour') then
      raise exception 'unknown setting %', v_key;
    end if;
  end loop;
  if p_changes ? 'rest_seconds' and ((p_changes->>'rest_seconds')::int not between 10 and 900) then
    raise exception 'rest_seconds must be 10-900';
  end if;
  if p_changes ? 'confidence_threshold' and ((p_changes->>'confidence_threshold')::numeric not between 0.5 and 0.99) then
    raise exception 'confidence_threshold must be 0.5-0.99';
  end if;
  if p_changes ? 'timezone' and not exists (select 1 from pg_timezone_names where name = p_changes->>'timezone') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown timezone');
  end if;
  -- A case, not "or": casting a jsonb string to numeric raises, and "or" may not short-circuit.
  if p_changes ? 'eod_from_hour' and not coalesce(case when jsonb_typeof(v_hour) = 'number'
    then v_hour::numeric = trunc(v_hour::numeric) and v_hour::numeric between 17 and 23 end, false) then
    return jsonb_build_object('status', 'invalid', 'detail', 'The EOD button can start from 5 PM to 11 PM, on the hour.');
  end if;

  select * into v_before from public.settings where id = 1 for update;

  update public.settings set
    rest_seconds = coalesce((p_changes->>'rest_seconds')::int, rest_seconds),
    context_blurb = case when p_changes ? 'context_blurb' then nullif(p_changes->>'context_blurb', '') else context_blurb end,
    confidence_threshold = coalesce((p_changes->>'confidence_threshold')::numeric, confidence_threshold),
    timezone = coalesce(p_changes->>'timezone', timezone),
    eod_from_hour = coalesce((v_hour::numeric)::smallint, eod_from_hour)
  where id = 1
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$$;
