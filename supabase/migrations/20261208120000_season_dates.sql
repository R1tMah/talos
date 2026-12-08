-- Long Term: seasons are started from the app, and each can have optional start and end
-- dates. The newest season (highest position) is still the current one; the dates are
-- shown and used for a season's overview, never to decide which season is current.

alter table public.seasons
  add column starts_on date,
  add column ends_on date,
  add constraint seasons_dates_order check (starts_on is null or ends_on is null or ends_on >= starts_on);

-- add_season gains the dates. Dropped and made again (not overloaded), so a call naming
-- only p_name and p_plan still finds exactly one function.
drop function public.add_season(text, text, text);

create function public.add_season(p_name text, p_plan text, p_starts date default null, p_ends date default null,
                                  p_tool text default 'manual')
returns jsonb language plpgsql set search_path = '' as $$
declare v_row public.seasons; v_action uuid;
begin
  if p_name is null or btrim(p_name) = '' then return jsonb_build_object('status', 'invalid', 'detail', 'name'); end if;
  if p_starts is not null and p_ends is not null and p_ends < p_starts then
    return jsonb_build_object('status', 'invalid', 'detail', 'dates');
  end if;
  insert into public.seasons (position, name, plan, starts_on, ends_on)
  values ((select coalesce(max(position), 0) + 1 from public.seasons), p_name, coalesce(p_plan, ''), p_starts, p_ends)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'seasons', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end; $$;

-- A season's dates, either or both null. One action, so Undo puts them back.
create function public.set_season_dates(p_id uuid, p_starts date, p_ends date, p_tool text default 'manual')
returns jsonb language plpgsql set search_path = '' as $$
declare v_before public.seasons; v_row public.seasons; v_action uuid;
begin
  if p_starts is not null and p_ends is not null and p_ends < p_starts then
    return jsonb_build_object('status', 'invalid', 'detail', 'dates');
  end if;
  select * into v_before from public.seasons where id = p_id and deleted_at is null for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if v_before.starts_on is not distinct from p_starts and v_before.ends_on is not distinct from p_ends then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;
  update public.seasons set starts_on = p_starts, ends_on = p_ends where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'seasons', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end; $$;

revoke execute on function
  public.add_season(text, text, date, date, text), public.set_season_dates(uuid, date, date, text)
from public, anon;
grant execute on function
  public.add_season(text, text, date, date, text), public.set_season_dates(uuid, date, date, text)
to authenticated;
