-- Long Term: the journals a user picked to read back under a season ("Journal entries from this
-- season"). Only the choice is stored. Entries stay in public.notes and are read, never copied.
--
-- A new table rather than a column on seasons: a new seasons column would change to_jsonb(seasons),
-- and undo_action would then see every earlier season action as a conflict.
--
-- One row per (season, journal), kept for good: unpicking soft-deletes it, picking again brings
-- it back, so Undo's soft delete and restore can never collide with the unique index.

create table public.season_journals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  created_at timestamptz not null default now(),
  season_id uuid not null references public.seasons(id),
  kind text not null check (kind in ('personal', 'journal', 'content', 'custom')),
  journal_id uuid references public.journals(id),
  deleted_at timestamptz,
  check ((kind = 'custom') = (journal_id is not null))
);

create unique index season_journals_pick_idx on public.season_journals
  (user_id, season_id, kind, coalesce(journal_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.season_journals enable row level security;
grant select, insert, update on public.season_journals to authenticated;
create policy owner_all on public.season_journals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Picks or unpicks one journal for one season. Work and Content are owner-only journals, so only
-- the owner can pick them. Returns { status: 'saved', row, action_id } (action_id null when
-- nothing changed) | { status: 'not_found' } | { status: 'invalid' }.
create function public.set_season_journal(p_season_id uuid, p_kind text, p_journal_id uuid, p_on boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.season_journals;
  v_row public.season_journals;
  v_action uuid;
begin
  if p_kind is null or p_kind not in ('personal', 'journal', 'content', 'custom')
     or (p_kind = 'custom') <> (p_journal_id is not null) or p_on is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if (p_kind in ('journal', 'content') and not public.is_owner())
     or not exists (select 1 from public.seasons where id = p_season_id and deleted_at is null)
     or (p_kind = 'custom' and not exists (select 1 from public.journals where id = p_journal_id and deleted_at is null)) then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_before from public.season_journals
  where season_id = p_season_id and kind = p_kind and journal_id is not distinct from p_journal_id
  for update;

  if not found then
    if not p_on then
      return jsonb_build_object('status', 'saved', 'row', null, 'action_id', null);
    end if;
    insert into public.season_journals (season_id, kind, journal_id)
    values (p_season_id, p_kind, p_journal_id)
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values ('manual', 'season_journals', v_row.id, null, to_jsonb(v_row))
    returning id into v_action;
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
  end if;

  if (v_before.deleted_at is null) = p_on then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.season_journals set deleted_at = case when p_on then null else now() end
  where id = v_before.id
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'season_journals', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.set_season_journal(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.set_season_journal(uuid, text, uuid, boolean) to authenticated;

-- Latest definition: 20261213220000_custom_journals.sql. Adds 'season_journals'.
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
                              'application_statuses', 'experience_categories', 'journals', 'season_journals'])
$$;
