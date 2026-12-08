-- Three more of the owner's own lists and numbers, made the way spending categories were
-- (20261208160000_spend_categories): application statuses, Recommendations categories, and
-- the window Spending counts over.
--
-- application_statuses and experience_categories have spend_categories' shape and its four
-- writes (add, rename, remove, move), each returning jsonb { status, row, action_id } and
-- logged for Undo. Rename moves every live row that carries the old name, all logged, and
-- returns every action id (the list row's first) so one Undo reverts them all. Remove is a
-- soft delete: it leaves the pickers, and rows that use it keep it.

-- ==== Application statuses =================================================================
-- Seeded with the five that used to be fixed, keyed, then every other status already in use,
-- by when it was first used. applications.status stays free text, as it always was: nothing
-- rejects a status, so code that writes a starting status by its old name keeps working
-- (application_status_name maps it to the owner's name for it).
--
-- 'applied' is where new applications start, so it can be renamed but not removed.

create table public.application_statuses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  key text unique,
  position int not null,
  deleted_at timestamptz
);

create unique index application_statuses_name_idx on public.application_statuses (lower(name)) where deleted_at is null;

alter table public.application_statuses enable row level security;
grant select, insert, update on public.application_statuses to authenticated;
create policy owner_all on public.application_statuses for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

insert into public.application_statuses (name, key, position) values
  ('Applied', 'applied', 1), ('OA Stage', 'oa', 2), ('Interview', 'interview', 3), ('Offer', 'offer', 4), ('Rejected', 'rejected', 5);

-- Of spellings that differ only in case, the most used one is listed (the unique index
-- allows one); the picker still shows the others on the applications that have them.
insert into public.application_statuses (name, position)
select name, 5 + row_number() over (order by first_used, name)
from (
  select distinct on (lower(status)) status as name, first_used
  from (
    select a.status, min(a.created_at) as first_used, count(*) as uses
    from public.applications a
    where a.deleted_at is null and a.status = btrim(a.status) and a.status <> '' and char_length(a.status) <= 40
      and not exists (select 1 from public.application_statuses s where lower(s.name) = lower(a.status))
    group by a.status
  ) spellings
  order by lower(status), uses desc, first_used
) used;

-- A starting status as code writes it ('Applied' when a "to apply" entry is checked off or
-- the extension adds one; the inbox's proposals) is the owner's live name for it, so it
-- follows a rename. A live status, or any other name, is itself.
create function public.application_status_name(p_status text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when exists (select 1 from public.application_statuses where name = p_status and deleted_at is null) then p_status
    else coalesce(
      (select name from public.application_statuses where deleted_at is null and key = case p_status
         when 'Applied' then 'applied' when 'OA Stage' then 'oa' when 'Interview' then 'interview'
         when 'Offer' then 'offer' when 'Rejected' then 'rejected' end),
      p_status)
  end
$$;

-- Inserts only: Undo and Redo replay rows with updates, and must put back exactly what was.
create function public.application_status_on_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.status := public.application_status_name(new.status);
  return new;
end;
$$;

create trigger applications_status_name before insert on public.applications
  for each row execute function public.application_status_on_insert();

-- Same as 20261107160000_inbox_updates, apart from the status a tracked application is set to
-- (marked below): the inbox proposes a starting status by its old name.
create or replace function public.apply_inbox_update(p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  u public.pending_inbox_updates;
  a public.applications;
  v_app jsonb;
  v_cb jsonb := null;
begin
  select * into u from public.pending_inbox_updates where id = p_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if u.application_id is not null then
    select * into a from public.applications where id = u.application_id and deleted_at is null;
  end if;
  if a.id is not null then
    -- Changed: the owner's name for the proposed status.
    v_app := public.update_application(a.id, a.company, a.position, a.applied_date, public.application_status_name(u.proposed_status), a.resume_name, 'inbox');
  else
    v_app := public.save_application(u.company, coalesce(nullif(btrim(u.role), ''), 'Unknown role'), u.email_date, u.proposed_status, null, 'inbox');
  end if;

  if u.kind in ('oa_invite', 'interview_invite') then
    v_cb := public.log_callback(u.email_date, coalesce(a.company, u.company), case u.kind when 'oa_invite' then 'OA' else 'Interview' end, null, null, null, 'inbox');
  end if;

  delete from public.pending_inbox_updates where id = p_id;
  return jsonb_build_object('status', 'saved', 'application', v_app, 'callback', v_cb);
end;
$$;

-- Adding a name a removed status has brings that one back, at the end, with its name as stored.
create function public.add_application_status(p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_existing public.application_statuses;
  v_before public.application_statuses;
  v_row public.application_statuses;
  v_next int;
  v_action uuid;
begin
  if v_name = '' or char_length(v_name) > 40 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.application_statuses in share row exclusive mode;
  select * into v_existing from public.application_statuses where lower(name) = lower(v_name) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  select coalesce(max(position), 0) + 1 into v_next from public.application_statuses where deleted_at is null;

  select * into v_before from public.application_statuses where lower(name) = lower(v_name) and deleted_at is not null
  order by deleted_at desc limit 1 for update;
  if found then
    update public.application_statuses set position = v_next, deleted_at = null
    where id = v_before.id returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'application_statuses', v_row.id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  else
    insert into public.application_statuses (name, position) values (v_name, v_next) returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'application_statuses', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Moves every live application with the old status to the new name, each logged.
create function public.rename_application_status(p_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_before public.application_statuses;
  v_existing public.application_statuses;
  v_row public.application_statuses;
  v_action uuid;
  v_app_ids uuid[];
begin
  if v_name = '' or char_length(v_name) > 40 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.application_statuses in share row exclusive mode;
  select * into v_before from public.application_statuses where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_name = v_before.name then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;
  select * into v_existing from public.application_statuses where lower(name) = lower(v_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  update public.application_statuses set name = v_name where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_statuses', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;

  with moved as (
    update public.applications s set status = v_name
    from public.applications b
    where b.id = s.id and s.status = v_before.name and s.deleted_at is null
    returning s.id, to_jsonb(b) as before, to_jsonb(s) as after
  ), logged as (
    insert into public.actions (tool, table_name, row_id, before, after)
    select p_tool, 'applications', id, before, after from moved
    returning id
  )
  select array_agg(id) into v_app_ids from logged;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', to_jsonb(array[v_action] || coalesce(v_app_ids, '{}')),
                            'moved', coalesce(array_length(v_app_ids, 1), 0));
end;
$$;

-- Soft delete. 'protected' for the status new applications start in.
create function public.remove_application_status(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.application_statuses;
  v_row public.application_statuses;
  v_action uuid;
begin
  select * into v_before from public.application_statuses where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.key = 'applied' then
    return jsonb_build_object('status', 'protected');
  end if;
  update public.application_statuses set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_statuses', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.move_application_status(p_id uuid, p_by int, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.application_statuses;
  v_other public.application_statuses;
  v_row public.application_statuses;
  v_other_row public.application_statuses;
  v_action uuid;
  v_other_action uuid;
begin
  if p_by is null or p_by not in (-1, 1) then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.application_statuses in share row exclusive mode;
  select * into v_before from public.application_statuses where id = p_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_by < 0 then
    select * into v_other from public.application_statuses
    where deleted_at is null and (position, id) < (v_before.position, v_before.id) order by position desc, id desc limit 1;
  else
    select * into v_other from public.application_statuses
    where deleted_at is null and (position, id) > (v_before.position, v_before.id) order by position, id limit 1;
  end if;
  if not found then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;

  update public.application_statuses
  set position = case when v_before.position = v_other.position then v_other.position + p_by else v_other.position end
  where id = p_id returning * into v_row;
  update public.application_statuses set position = v_before.position where id = v_other.id returning * into v_other_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_statuses', v_other.id, to_jsonb(v_other), to_jsonb(v_other_row)) returning id into v_other_action;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_statuses', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', jsonb_build_array(v_other_action, v_action));
end;
$$;

-- ==== Recommendations categories ===========================================================
-- Seeded with the ten that used to be fixed, in the order the app showed them. In place of
-- the old check, as for spending: a deferred constraint trigger requires a new or changed
-- category to name a row, live or removed, and a category's name can't change while live
-- items still carry the old one. Nothing maps to these by key, so key stays null; the last
-- live category can't be removed, so the picker always has one.

create table public.experience_categories (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  key text unique,
  position int not null,
  deleted_at timestamptz
);

create unique index experience_categories_name_idx on public.experience_categories (lower(name)) where deleted_at is null;

alter table public.experience_categories enable row level security;
grant select, insert, update on public.experience_categories to authenticated;
create policy owner_all on public.experience_categories for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

insert into public.experience_categories (name, position) values
  ('Books', 1), ('Podcasts', 2), ('Movies & TV', 3), ('Music', 4), ('Restaurants & Dining', 5), ('Travel Experiences', 6),
  ('Physical Hobbies', 7), ('Wellness Routines', 8), ('Career Strategies', 9), ('Financial Vehicles', 10);

alter table public.life_experiences drop constraint life_experiences_category_check;

create function public.experience_category_known()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_category text;
begin
  -- The row as it is at commit, as in spend_category_known.
  select category into v_category from public.life_experiences where id = new.id and deleted_at is null;
  if v_category is not null and not exists (select 1 from public.experience_categories where name = v_category) then
    raise exception using errcode = '23514', message = format('"%s" is not a Recommendations category', v_category);
  end if;
  return null;
end;
$$;

create constraint trigger life_experiences_category_known after insert on public.life_experiences
  deferrable initially deferred for each row execute function public.experience_category_known();
create constraint trigger life_experiences_category_changed after update of category on public.life_experiences
  deferrable initially deferred for each row when (old.category is distinct from new.category)
  execute function public.experience_category_known();

create function public.experience_category_still_named()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.experience_categories where name = old.name)
     and exists (select 1 from public.life_experiences where category = old.name and deleted_at is null) then
    raise exception using errcode = '23514', message = format('Recommendations still use "%s"', old.name);
  end if;
  return null;
end;
$$;

create constraint trigger experience_categories_still_named after update of name on public.experience_categories
  deferrable initially deferred for each row when (old.name is distinct from new.name)
  execute function public.experience_category_still_named();

create function public.add_experience_category(p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_existing public.experience_categories;
  v_before public.experience_categories;
  v_row public.experience_categories;
  v_next int;
  v_action uuid;
begin
  if v_name = '' or char_length(v_name) > 40 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.experience_categories in share row exclusive mode;
  select * into v_existing from public.experience_categories where lower(name) = lower(v_name) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  select coalesce(max(position), 0) + 1 into v_next from public.experience_categories where deleted_at is null;

  select * into v_before from public.experience_categories where lower(name) = lower(v_name) and deleted_at is not null
  order by deleted_at desc limit 1 for update;
  if found then
    update public.experience_categories set position = v_next, deleted_at = null
    where id = v_before.id returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'experience_categories', v_row.id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  else
    insert into public.experience_categories (name, position) values (v_name, v_next) returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'experience_categories', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Moves every live recommendation and experience under the old name along, each logged.
create function public.rename_experience_category(p_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_before public.experience_categories;
  v_existing public.experience_categories;
  v_row public.experience_categories;
  v_action uuid;
  v_item_ids uuid[];
begin
  if v_name = '' or char_length(v_name) > 40 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.experience_categories in share row exclusive mode;
  select * into v_before from public.experience_categories where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_name = v_before.name then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;
  select * into v_existing from public.experience_categories where lower(name) = lower(v_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  update public.experience_categories set name = v_name where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'experience_categories', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;

  with moved as (
    update public.life_experiences s set category = v_name
    from public.life_experiences b
    where b.id = s.id and s.category = v_before.name and s.deleted_at is null
    returning s.id, to_jsonb(b) as before, to_jsonb(s) as after
  ), logged as (
    insert into public.actions (tool, table_name, row_id, before, after)
    select p_tool, 'life_experiences', id, before, after from moved
    returning id
  )
  select array_agg(id) into v_item_ids from logged;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', to_jsonb(array[v_action] || coalesce(v_item_ids, '{}')),
                            'moved', coalesce(array_length(v_item_ids, 1), 0));
end;
$$;

-- Soft delete. 'protected' for the last live one.
create function public.remove_experience_category(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.experience_categories;
  v_row public.experience_categories;
  v_action uuid;
begin
  lock table public.experience_categories in share row exclusive mode;
  select * into v_before from public.experience_categories where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not exists (select 1 from public.experience_categories where deleted_at is null and id <> p_id) then
    return jsonb_build_object('status', 'protected');
  end if;
  update public.experience_categories set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'experience_categories', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.move_experience_category(p_id uuid, p_by int, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.experience_categories;
  v_other public.experience_categories;
  v_row public.experience_categories;
  v_other_row public.experience_categories;
  v_action uuid;
  v_other_action uuid;
begin
  if p_by is null or p_by not in (-1, 1) then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.experience_categories in share row exclusive mode;
  select * into v_before from public.experience_categories where id = p_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_by < 0 then
    select * into v_other from public.experience_categories
    where deleted_at is null and (position, id) < (v_before.position, v_before.id) order by position desc, id desc limit 1;
  else
    select * into v_other from public.experience_categories
    where deleted_at is null and (position, id) > (v_before.position, v_before.id) order by position, id limit 1;
  end if;
  if not found then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;

  update public.experience_categories
  set position = case when v_before.position = v_other.position then v_other.position + p_by else v_other.position end
  where id = p_id returning * into v_row;
  update public.experience_categories set position = v_before.position where id = v_other.id returning * into v_other_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'experience_categories', v_other.id, to_jsonb(v_other), to_jsonb(v_other_row)) returning id into v_other_action;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'experience_categories', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', jsonb_build_array(v_other_action, v_action));
end;
$$;

-- ==== The spending window ==================================================================
-- Spending counts from spending_since on, and its rolling view is the last
-- spending_rolling_days days. The defaults are the values that used to be fixed. Checked on
-- the columns too, since the owner can update settings directly (owner_all). A function of
-- its own rather than update_settings, which another change is redefining.

alter table public.settings
  add column spending_since date not null default '2026-10-25',
  add column spending_rolling_days smallint not null default 30
    constraint settings_spending_rolling_days_check check (spending_rolling_days between 1 and 365);

-- 'invalid' with words the app shows; 'unchanged' when both are as they were. Logged like
-- update_settings (settings has no row id, so it isn't undoable).
create function public.set_spending_window(p_since date, p_days int, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.settings;
  v_row public.settings;
begin
  if p_since is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick the day Spending starts counting from.');
  end if;
  if p_days is null or p_days not between 1 and 365 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The rolling view is 1 to 365 days.');
  end if;
  select * into v_before from public.settings where id = 1 for update;
  if v_before.spending_since = p_since and v_before.spending_rolling_days = p_days then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;
  update public.settings set spending_since = p_since, spending_rolling_days = p_days where id = 1 returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$$;

-- ==== Undo ================================================================================
-- Undo covers both new lists. Full list: start from the latest definition when changing it
-- (20261208160000_spend_categories).
create or replace function public.undoable_table(p_table text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_table = any (array['weights', 'breaks', 'food_log', 'saved_meals', 'leetcode_log', 'callbacks', 'notes',
                              'applications', 'foods', 'workouts', 'sets', 'exercises', 'application_reminders', 'runs',
                              'reminders', 'finance_transactions', 'checking_balances', 'vanguard_holdings', 'subscriptions',
                              'seasons', 'season_notes', 'phases', 'spending', 'life_experiences', 'eod_answers',
                              'callback_updates', 'chess_notes', 'saved_spends', 'application_resumes', 'resume_templates',
                              'resume_entries', 'resume_bullets', 'resume_skill_lines', 'job_attachments', 'spend_categories',
                              'application_statuses', 'experience_categories'])
$$;

-- ==== Access ===============================================================================
revoke execute on function
  public.application_status_name(text),
  public.application_status_on_insert(),
  public.add_application_status(text, text),
  public.rename_application_status(uuid, text, text),
  public.remove_application_status(uuid, text),
  public.move_application_status(uuid, int, text),
  public.experience_category_known(),
  public.experience_category_still_named(),
  public.add_experience_category(text, text),
  public.rename_experience_category(uuid, text, text),
  public.remove_experience_category(uuid, text),
  public.move_experience_category(uuid, int, text),
  public.set_spending_window(date, int, text)
from public, anon;
grant execute on function
  public.application_status_name(text),
  public.add_application_status(text, text),
  public.rename_application_status(uuid, text, text),
  public.remove_application_status(uuid, text),
  public.move_application_status(uuid, int, text),
  public.add_experience_category(text, text),
  public.rename_experience_category(uuid, text, text),
  public.remove_experience_category(uuid, text),
  public.move_experience_category(uuid, int, text),
  public.set_spending_window(date, int, text)
to authenticated;
