-- Multi-user, phase 1: every user-owned row records whose it is, and RLS lets a signed-in
-- person see and write only their own rows. For the owner nothing changes: every existing
-- row is theirs, and writes without a login (service key) still land as theirs.
--
-- lc_catalog is the one shared table (the LeetCode problem catalog, the same for everyone):
-- anyone signed in reads it, only the owner writes it. custom_tools gets a user_id but
-- stays owner-only, because a custom tool runs as service_role and could read anyone's data.
--
-- The functions that must filter by user themselves (the ones RLS doesn't cover: security
-- definer, service-key callers, triggers checking a per-user list) follow in
-- 20261211100100_user_scoped_functions.sql.

-- The user a new row belongs to: the signed-in person, else the owner.
--
-- The owner fallback is temporary. The service-key paths (connector, extension, crons) have
-- no auth.uid(), and without it every one of their inserts would fail the not-null check.
-- Phase 2 maps each of those to a user and removes the fallback, so a write with no user
-- fails instead of landing in the owner's data.
create function public.default_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.uid(), '440421a2-aa8b-4990-875e-f1433dd8be01'::uuid)
$$;

revoke execute on function public.default_user_id() from public, anon;
grant execute on function public.default_user_id() to authenticated, service_role;

do $$
declare
  v_shared constant text[] := array['lc_catalog'];
  v_owned constant text[] := array[
    'about_edits', 'actions', 'api_usage', 'application_reminders', 'application_resumes',
    'application_statuses', 'applications', 'breaks', 'callback_updates', 'callbacks',
    'checking_balances', 'chess_notes', 'curriculum_modules', 'curriculums', 'custom_tools',
    'daily_targets', 'eod_answers', 'eod_questions', 'exercises', 'experience_categories',
    'extension_capture_actions', 'extension_tokens', 'finance_transactions', 'food_log', 'foods',
    'future_letter_ids', 'future_letters', 'google_auth', 'home_cards', 'inbox_messages',
    'inbox_scan', 'job_attachments', 'leetcode_log', 'life_experiences', 'message_followups',
    'message_log', 'mock_answers', 'mock_questions', 'mock_sessions', 'mock_settings',
    'module_messages', 'net_worth_snapshots', 'notes', 'pending_inbox_updates', 'pending_proposals',
    'phases', 'plaid_items', 'plan_exercises', 'plans', 'prep_completions', 'push_log',
    'push_settings', 'push_subscriptions', 'reminders', 'resume_bullets', 'resume_entries',
    'resume_skill_lines', 'resume_templates', 'runs', 'saved_meal_items', 'saved_meals',
    'saved_spends', 'season_notes', 'seasons', 'sets', 'settings', 'spend_categories', 'spending',
    'subscriptions', 'vanguard_holdings', 'watch_items', 'watch_sources', 'weekly_email',
    'weights', 'workout_log', 'workouts'];
  -- One row each until now, with id 1. They become one row per user; id stays 1 on every
  -- row, so the app's .eq("id", 1) still finds the signed-in person's own row through RLS.
  v_single constant text[] := array[
    'about_edits', 'google_auth', 'home_cards', 'inbox_scan', 'mock_settings', 'push_settings',
    'settings', 'weekly_email'];
  -- Keyed by a natural key that is per person: the key becomes (user_id, ...).
  v_natural constant text[] := array['daily_targets', 'net_worth_snapshots', 'prep_completions'];
  t text;
  r record;
  v_def text;
  v_cols text;
begin
  -- A table added later must be classified here, or this migration stops.
  for t in select c.relname from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
             and not (c.relname = any (v_owned || v_shared)) loop
    raise exception 'table public.% is neither user-owned nor shared', t;
  end loop;

  foreach t in array v_owned loop
    -- The constant default fills existing rows without an UPDATE, so no update trigger fires.
    execute format('alter table public.%I add column user_id uuid not null default %L references auth.users(id)',
                   t, '440421a2-aa8b-4990-875e-f1433dd8be01');
    execute format('alter table public.%I alter column user_id set default public.default_user_id()', t);
    execute format('create index %I on public.%I (user_id)', t || '_user_id', t);

    -- Same policies, same commands and roles: only "is the owner" becomes "is this row's user".
    -- custom_tools keeps is_owner().
    if t <> 'custom_tools' then
      for r in select * from pg_policies p
               where p.schemaname = 'public' and p.tablename = t loop
        if coalesce(r.qual, '') || coalesce(r.with_check, '') not like '%is_owner()%' then
          raise exception 'policy % on % is not an is_owner() policy', r.policyname, t;
        end if;
        execute format('drop policy %I on public.%I', r.policyname, t);
        execute format('create policy %I on public.%I as %s for %s to %s %s %s',
          r.policyname, t, r.permissive, r.cmd,
          (select string_agg(quote_ident(x), ', ') from unnest(r.roles) x),
          case when r.qual is not null then 'using (user_id = (select auth.uid()))' else '' end,
          case when r.with_check is not null then 'with check (user_id = (select auth.uid()))' else '' end);
      end loop;
    end if;

    -- Uniqueness becomes per user: one person's row never blocks another's.
    for r in select i.indexrelid, con.conname
             from pg_index i
             left join pg_constraint con on con.conindid = i.indexrelid and con.conrelid = i.indrelid and con.contype = 'u'
             where i.indrelid = format('public.%I', t)::regclass and i.indisunique and not i.indisprimary loop
      if r.conname is not null then
        v_def := pg_get_constraintdef((select oid from pg_constraint where conname = r.conname and conrelid = format('public.%I', t)::regclass));
        execute format('alter table public.%I drop constraint %I', t, r.conname);
        execute format('alter table public.%I add constraint %I %s', t, r.conname, replace(v_def, 'UNIQUE (', 'UNIQUE (user_id, '));
      else
        v_def := pg_get_indexdef(r.indexrelid);
        if v_def not like '% USING btree (%' then
          raise exception 'unexpected unique index on %: %', t, v_def;
        end if;
        execute format('drop index public.%I', (select relname from pg_class where oid = r.indexrelid));
        execute regexp_replace(v_def, ' USING btree \(', ' USING btree (user_id, ');
      end if;
    end loop;
  end loop;

  foreach t in array v_single || v_natural loop
    select con.conname, (select string_agg(quote_ident(a.attname), ', ' order by k.n)
                         from unnest(con.conkey) with ordinality k(attnum, n)
                         join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as cols
      into r
      from pg_constraint con where con.conrelid = format('public.%I', t)::regclass and con.contype = 'p';
    v_cols := case when t = any (v_single) then 'user_id' else 'user_id, ' || r.cols end;
    execute format('alter table public.%I drop constraint %I', t, r.conname);
    execute format('alter table public.%I add constraint %I primary key (%s)', t, r.conname, v_cols);
  end loop;

  foreach t in array v_single loop
    execute format('alter table public.%I alter column id drop identity if exists', t);
    execute format('alter table public.%I alter column id set default 1', t);
    if not exists (select 1 from pg_constraint where conrelid = format('public.%I', t)::regclass
                   and contype = 'c' and pg_get_constraintdef(oid) = 'CHECK ((id = 1))') then
      execute format('alter table public.%I add constraint %I check (id = 1)', t, t || '_id_check');
    end if;
  end loop;
end $$;

-- Shared reference data: everyone signed in reads it; only the owner adds to it (lc_add_alias
-- learns aliases from what was typed, and one person's typo shouldn't reach everyone).
drop policy owner_all on public.lc_catalog;
create policy shared_read on public.lc_catalog for select to authenticated using (true);
create policy owner_insert on public.lc_catalog for insert to authenticated with check ((select public.is_owner()));
create policy owner_update on public.lc_catalog for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
