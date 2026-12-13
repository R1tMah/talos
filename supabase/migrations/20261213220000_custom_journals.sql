-- Custom journals: users add any journal they want ("Gratitude", "Dreams", "Book notes"),
-- rename or soft-delete it, and log notes to it from the UI, chat or the connector.
--
-- Storage: public.journals (user_id, name, position, deleted_at) plus notes.journal_id with
-- notes.kind = 'custom'. Built-in kinds ('content', 'journal', 'personal', 'weight', 'talos',
-- 'sysdesign', 'aiassisted') keep journal_id null and behave identically to before.

create table public.journals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  created_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40 and name !~ '[:\r\n]'),
  position int not null,
  deleted_at timestamptz
);

create index journals_user_id on public.journals (user_id);
create unique index journals_user_name_idx on public.journals (user_id, lower(name)) where deleted_at is null;

alter table public.journals enable row level security;
grant select, insert, update on public.journals to authenticated;
create policy owner_all on public.journals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---- Notes link --------------------------------------------------------------------------

alter table public.notes add column journal_id uuid references public.journals(id);
create index notes_journal_id_idx on public.notes (journal_id) where journal_id is not null;

alter table public.notes drop constraint notes_kind_check;
alter table public.notes add constraint notes_kind_check
  check (kind = any (array['content', 'journal', 'weight', 'personal', 'talos', 'sysdesign', 'aiassisted', 'custom']));

alter table public.notes add constraint notes_journal_id_check
  check ((kind = 'custom' and journal_id is not null) or (kind <> 'custom' and journal_id is null));

-- undo_action compares the live row to the action's after copy as jsonb. Adding journal_id
-- gives existing notes rows `"journal_id": null`, so backfill prior notes actions to match.
update public.actions
set after = after || '{"journal_id": null}'::jsonb
where table_name = 'notes' and after is not null and not after ? 'journal_id';

update public.actions
set before = before || '{"journal_id": null}'::jsonb
where table_name = 'notes' and before is not null and not before ? 'journal_id';

-- Security definer so direct writes (or service-role paths) can never attach a note to
-- another user's journal.
create function public.notes_journal_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.journal_id is not null and not exists (
    select 1 from public.journals j where j.id = new.journal_id and j.user_id = new.user_id
  ) then
    raise exception 'journal does not belong to user' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.notes_journal_owner() from public, anon, authenticated;

create trigger notes_journal_owner before insert or update of journal_id on public.notes
for each row execute function public.notes_journal_owner();

-- ---- Reserved names & CRUD ---------------------------------------------------------------

create function public.journal_name_reserved(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(coalesce(p_name, ''))) = any (array[
    'content', 'content idea', 'content ideas',
    'work', 'work journal', 'journal', 'journals',
    'personal', 'personal journal', 'diary',
    'talos', 'add to talos', 'talos improvement', 'talos improvements', 'talos idea',
    'eod', 'end of day', 'end of the day',
    'weight', 'weigh in', 'weigh-in', 'lifts', 'workout', 'workouts',
    'nutrition', 'food', 'meal', 'meals', 'calories', 'protein',
    'leetcode', 'lc', 'leet code', 'neetcode', 'neet code',
    'runs', 'run', 'running',
    'applications', 'application', 'apps', 'applied', 'apply',
    'callbacks', 'callback', 'interview', 'interviews', 'oa',
    'sysdesign', 'system design', 'system design mocks',
    'aiassisted', 'ai-assisted', 'ai-assisted mocks', 'ai assisted', 'ai assisted mocks',
    'behavioral', 'behavioral mocks',
    'longterm', 'long term', 'long-term',
    'learning',
    'experiences', 'experience', 'recommendation', 'recommendations', 'recs', 'to try',
    'subscriptions', 'subscription', 'subs', 'subscribe',
    'spending', 'spend', 'spent', 'money', 'purchase', 'purchases', 'finances',
    'portfolio', 'reminders', 'reminder', 'long-term reminders', 'letters', 'future letters',
    'chess', 'watch', 'settings'
  ])
$$;

create function public.add_journal(p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := (select public.default_user_id());
  v_name text := btrim(coalesce(p_name, ''));
  v_existing public.journals;
  v_row public.journals;
  v_next int;
  v_action uuid;
begin
  if v_user is null then
    raise exception 'no user' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 40 or v_name ~ '[:\r\n]' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Name must be 1 to 40 characters with no colons.');
  end if;
  if public.journal_name_reserved(v_name) then
    return jsonb_build_object('status', 'reserved', 'detail', format('"%s" is already used by another tab or command.', v_name));
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('journals:' || v_user::text, 0));

  select * into v_existing from public.journals
  where user_id = v_user and lower(name) = lower(v_name) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'detail', format('You already have a "%s" journal.', v_existing.name), 'existing', to_jsonb(v_existing));
  end if;

  select coalesce(max(position), 0) + 1 into v_next from public.journals where user_id = v_user and deleted_at is null;

  insert into public.journals (user_id, name, position)
  values (v_user, v_name, v_next)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'journals', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.rename_journal(p_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := (select public.default_user_id());
  v_name text := btrim(coalesce(p_name, ''));
  v_before public.journals;
  v_existing public.journals;
  v_row public.journals;
  v_action uuid;
begin
  if v_user is null then
    raise exception 'no user' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 40 or v_name ~ '[:\r\n]' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Name must be 1 to 40 characters with no colons.');
  end if;
  if public.journal_name_reserved(v_name) then
    return jsonb_build_object('status', 'reserved', 'detail', format('"%s" is already used by another tab or command.', v_name));
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('journals:' || v_user::text, 0));

  select * into v_before from public.journals where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_name = v_before.name then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;

  select * into v_existing from public.journals
  where user_id = v_user and lower(name) = lower(v_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'detail', format('You already have a "%s" journal.', v_existing.name), 'existing', to_jsonb(v_existing));
  end if;

  update public.journals set name = v_name where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'journals', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.remove_journal(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.journals;
  v_row public.journals;
  v_action uuid;
begin
  select * into v_before from public.journals where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.journals set deleted_at = now() where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'journals', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- add_note: accepts optional p_journal_id for kind = 'custom' -------------------------

drop function public.add_note(text, date, text, text);
create function public.add_note(p_kind text, p_date date, p_body text, p_tool text default 'manual', p_journal_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row public.notes;
  v_action uuid;
begin
  if p_kind = 'custom' then
    if p_journal_id is null or not exists (
      select 1 from public.journals
      where id = p_journal_id and user_id = (select public.default_user_id()) and deleted_at is null
    ) then
      return jsonb_build_object('status', 'not_found');
    end if;
  elsif p_journal_id is not null then
    return jsonb_build_object('status', 'invalid');
  end if;

  insert into public.notes (kind, logical_date, body, journal_id)
  values (p_kind, p_date, p_body, p_journal_id)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'notes', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Undo --------------------------------------------------------------------------------
-- Latest definition: 20261208180000_statuses_categories_window.sql. Adds 'journals'.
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
                              'application_statuses', 'experience_categories', 'journals'])
$$;

-- Latest definition: 20261211100100_user_scoped_functions.sql. Refuses bringing back a
-- deleted journal whose name is already taken by another live journal.
create or replace function public.undo_action(p_action_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_act public.actions;
  v_cur jsonb;
  v_target jsonb;
  v_new jsonb;
  v_cols text;
  v_tool text;
  v_id uuid;
  v_meals jsonb;
begin
  if p_action_id is null then
    select * into v_act from public.actions
    where user_id = (select public.default_user_id()) and undone_at is null and tool not in ('undo', 'redo') and row_id is not null
    order by created_at desc limit 1
    for update;
    if not found then
      return jsonb_build_object('status', 'nothing');
    end if;
  else
    select * into v_act from public.actions
    where id = p_action_id and user_id = (select public.default_user_id()) and undone_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  if not public.undoable_table(v_act.table_name) or v_act.row_id is null then
    return jsonb_build_object('status', 'unsupported');
  end if;

  execute format('select to_jsonb(t) from public.%I t where id = $1', v_act.table_name) into v_cur using v_act.row_id;
  -- user_id is left out: actions logged before rows had one don't list it.
  if (v_cur - 'user_id') is distinct from (v_act.after - 'user_id') then
    return jsonb_build_object('status', 'conflict', 'action', to_jsonb(v_act));
  end if;

  -- Insert: soft delete. Update/delete: back to the row as it was.
  v_target := case when v_act.before is null then v_cur || jsonb_build_object('deleted_at', now()) else v_act.before end;

  -- New: one live weight per day, as save_weight keeps it.
  if v_act.table_name = 'weights' and v_target->>'deleted_at' is null
     and exists (select 1 from public.weights w
                 where w.user_id = v_act.user_id and w.logical_date = (v_target->>'logical_date')::date
                   and w.deleted_at is null and w.id <> v_act.row_id) then
    return jsonb_build_object('status', 'conflict', 'detail', 'day_taken', 'action', to_jsonb(v_act));
  end if;

  -- New: a food a live saved meal lists as an ingredient stays live, as delete_food keeps it.
  if v_act.table_name = 'foods' and v_target->>'deleted_at' is not null then
    select jsonb_agg(distinct m.name) into v_meals
    from public.saved_meal_items i
    join public.saved_meals m on m.id = i.saved_meal_id and m.deleted_at is null
    where i.user_id = v_act.user_id and i.food_id = v_act.row_id and i.deleted_at is null;
    if v_meals is not null then
      return jsonb_build_object('status', 'conflict', 'detail', 'food_in_meal', 'meals', v_meals, 'action', to_jsonb(v_act));
    end if;
  end if;

  -- One live custom journal per name (case-insensitive), as add_journal and rename_journal keep it.
  if v_act.table_name = 'journals' and v_target->>'deleted_at' is null
     and exists (select 1 from public.journals j
                 where j.user_id = v_act.user_id and lower(j.name) = lower(v_target->>'name')
                   and j.deleted_at is null and j.id <> v_act.row_id) then
    return jsonb_build_object('status', 'conflict', 'detail', 'name_taken', 'action', to_jsonb(v_act));
  end if;

  select string_agg(format('%I = r.%I', column_name, column_name), ', ') into v_cols
  from information_schema.columns
  -- A row never changes hands, and a snapshot from before rows had a user_id would set it null.
  where table_schema = 'public' and table_name = v_act.table_name and column_name not in ('id', 'user_id');

  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2 returning to_jsonb(t)',
                 v_act.table_name, v_cols, v_act.table_name)
    into v_new using v_target, v_act.row_id;

  -- Undoing an undo is a redo: the original becomes undoable again.
  v_tool := case when v_act.tool = 'undo' then 'redo' else 'undo' end;
  if v_tool = 'redo' then
    update public.actions set undone_at = null where id = v_act.reverts;
  end if;
  update public.actions set undone_at = now() where id = v_act.id;

  insert into public.actions (tool, table_name, row_id, before, after, reverts)
  values (v_tool, v_act.table_name, v_act.row_id, v_cur, v_new, v_act.id)
  returning id into v_id;

  return jsonb_build_object(
    'status', 'done',
    'kind', v_tool,
    -- What was reverted, described from the original action for the app's message.
    'action', (select to_jsonb(a) from public.actions a where a.id = coalesce(case when v_tool = 'redo' then v_act.reverts end, v_act.id)),
    'redo_id', case when v_tool = 'undo' then v_id end
  );
end;
$$;

-- ---- Access ------------------------------------------------------------------------------

revoke execute on function
  public.journal_name_reserved(text),
  public.add_journal(text, text),
  public.rename_journal(uuid, text, text),
  public.remove_journal(uuid, text),
  public.add_note(text, date, text, text, uuid)
from public, anon;

grant execute on function
  public.journal_name_reserved(text),
  public.add_journal(text, text),
  public.rename_journal(uuid, text, text),
  public.remove_journal(uuid, text),
  public.add_note(text, date, text, text, uuid)
to authenticated;
