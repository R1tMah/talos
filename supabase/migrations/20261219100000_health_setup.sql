-- Health setup (onboarding's optional health branch, and Settings > Health setup): the answers
-- to "What do you want to track?", the weight direction and pace, and where the branch is, so a
-- reload or another device resumes on the screen the user left. One row per user, made on the
-- first save.
--
-- Not logged for Undo, like public.onboarding: it is setup progress and preferences, not
-- entries. The calorie and protein targets it leads to still save through set_targets, which
-- Undo covers.
--
-- A new table and a new function only: nothing existing changes, so prod's current code is
-- unaffected, and delete_account_rows (which finds every table with user_id) removes it.

create table public.health_setup (
  user_id uuid primary key default public.default_user_id() references auth.users(id),
  -- not_started: never opened, or backed out of. later: "Configure later". skipped: Skip.
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'later', 'skipped', 'done')),
  -- The screen an in-progress branch is on.
  screen text check (screen in ('intro', 'focus', 'weight_direction', 'nutrition_targets', 'lifts')),
  focus text[] not null default '{}'
    check (focus <@ array['weight', 'strength', 'activity', 'nutrition', 'general', 'logging']::text[]),
  direction text check (direction in ('lose', 'maintain', 'gain', 'observe')),
  -- Pounds a week, the size of the change the direction asks for.
  pace numeric(4, 2) check (pace between 0 and 5),
  updated_at timestamptz not null default now()
);

alter table public.health_setup enable row level security;
revoke all on public.health_setup from anon, authenticated;
grant select on public.health_setup to authenticated;
grant insert (user_id) on public.health_setup to authenticated;
grant update (status, screen, focus, direction, pace, updated_at) on public.health_setup to authenticated;
grant all on public.health_setup to service_role;
create policy own_read on public.health_setup for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on public.health_setup for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on public.health_setup for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Changes the caller's health setup: any of status, screen, focus, direction and pace (a key
-- given as null clears it). The table's checks refuse a bad value. Security invoker, so RLS
-- keeps it to the caller's own row.
create function public.save_health_setup(p_changes jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_key text;
  v_row public.health_setup;
begin
  if v_user is null then
    raise exception 'save_health_setup: no user' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'object' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Changes must be an object.');
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('status', 'screen', 'focus', 'direction', 'pace') then
      return jsonb_build_object('status', 'invalid', 'detail', format('Unknown field %s.', v_key));
    end if;
  end loop;
  if p_changes ? 'focus' and (jsonb_typeof(p_changes->'focus') <> 'array' or exists (
    select 1 from jsonb_array_elements(p_changes->'focus') f where jsonb_typeof(f) <> 'string'
  )) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Focus must be a list.');
  end if;
  if p_changes ? 'pace' and jsonb_typeof(p_changes->'pace') not in ('null', 'number') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pace must be a number, or null.');
  end if;
  if p_changes ? 'status' and jsonb_typeof(p_changes->'status') <> 'string' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Status must be given.');
  end if;

  insert into public.health_setup (user_id) values (v_user) on conflict (user_id) do nothing;
  update public.health_setup set
    status = coalesce(p_changes->>'status', status),
    screen = case when p_changes ? 'screen' then p_changes->>'screen' else screen end,
    focus = case when p_changes ? 'focus' then array(select distinct jsonb_array_elements_text(p_changes->'focus')) else focus end,
    direction = case when p_changes ? 'direction' then p_changes->>'direction' else direction end,
    pace = case when p_changes ? 'pace' then (p_changes->>'pace')::numeric else pace end,
    updated_at = now()
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.save_health_setup(jsonb) from public, anon;
grant execute on function public.save_health_setup(jsonb) to authenticated;
