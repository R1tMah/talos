-- Multi-user data separation: a second person sees and writes only their own rows.
--
-- Needs 20261211100000_user_ownership and 20261211100100_user_scoped_functions applied, and,
-- since a new login is now given its own starting rows, 20261211120000_service_scope.
-- Until the owner applies them, this file fails (there is no user_id column yet). Before
-- then, scripts/check-user-isolation.mjs checks the same things on a local copy.
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);

-- The owner's rows for the second user to try: a weigh-in and its action.
select pg_temp.put('ow', public.save_weight('2099-05-01', 180.5)::text);
select pg_temp.put('ow_id', pg_temp.get('ow')::jsonb->'row'->>'id');
select pg_temp.put('ow_action', pg_temp.get('ow')::jsonb->>'action_id');
select pg_temp.put('owner_settings', (select count(*)::text from public.settings));
-- A category only the owner has, for the second user to be refused.
select public.add_spend_category('Isolation owner-only category');

-- A second login. auth.users is out of the authenticated role's reach, so this one insert
-- runs as the session's own role.
reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'isolation-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

-- Sees nothing of the owner's, in every user-owned table it may read. Their own starting rows
-- (made when the login was created) don't count.
create function pg_temp.leaks() returns text
language plpgsql as $$
declare
  t text;
  n int;
  v_out text := '';
begin
  for t in select c.relname from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'lc_catalog'
             and has_table_privilege('authenticated', c.oid, 'select') loop
    -- A table with no user_id (account_deletions: owner-only) must show the second user nothing.
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = t and column_name = 'user_id') then
      execute format('select count(*) from public.%I where user_id is distinct from auth.uid()', t) into n;
    else
      execute format('select count(*) from public.%I', t) into n;
    end if;
    if n > 0 then
      v_out := v_out || t || ': ' || n || ' ';
    end if;
  end loop;
  return nullif(v_out, '');
end $$;
select pg_temp.put('leaks', pg_temp.leaks());
select pg_temp.ok('second user sees none of the owner''s rows', pg_temp.get('leaks') is null, pg_temp.get('leaks'));
select pg_temp.ok('second user reads the shared LeetCode catalog', exists (select 1 from public.lc_catalog));

-- Saves their own rows.
select pg_temp.ok('second user was given a settings row on sign-up, so another is refused',
  pg_temp.err($$insert into public.settings default values$$) = '23505');
select pg_temp.ok('...which is theirs, with id 1',
  (select count(*) = 1 and bool_and(id = 1 and user_id = pg_temp.get('other')::uuid) from public.settings));
select pg_temp.put('w', public.save_weight('2099-05-01', 140)::text);
select pg_temp.ok('second user logs a weigh-in on a day the owner has one',
  pg_temp.get('w')::jsonb->>'status' = 'saved', pg_temp.get('w'));
select pg_temp.ok('...and it is theirs', pg_temp.get('w')::jsonb->'row'->>'user_id' = pg_temp.get('other'));
select pg_temp.ok('second user logs food', public.log_food('2099-05-01', 'Rice', 200, 4)->>'status' = 'saved');
select pg_temp.ok('second user adds a note', public.add_note('journal', '2099-05-01', 'Mine')->>'status' = 'saved');
select pg_temp.ok('second user can''t spend in a category they don''t have (the owner''s don''t count)',
  pg_temp.at_commit($$select public.log_spending('2099-05-01', 3, 'Bus', 'Isolation owner-only category')$$) = '23514');
select pg_temp.ok('second user adds their own category',
  public.add_spend_category('Isolation test category')->>'status' = 'saved');
select pg_temp.ok('second user spends in it',
  pg_temp.at_commit($$select public.log_spending('2099-05-01', 9, 'Thing', 'Isolation test category')$$) is null);

-- Can't touch the owner's rows.
-- How many rows a statement changed: a data-modifying WITH can't sit inside a subquery.
create function pg_temp.touched(p_sql text) returns int
language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;
select pg_temp.ok('second user can''t undo the owner''s action',
  public.undo_action(pg_temp.get('ow_action')::uuid)->>'status' = 'not_found');
select pg_temp.ok('second user''s update of the owner''s weight touches nothing',
  pg_temp.touched(format($$update public.weights set weight_lb = 1 where id = %L$$, pg_temp.get('ow_id'))) = 0);
select pg_temp.ok('second user''s soft delete of the owner''s weight touches nothing',
  pg_temp.touched(format($$update public.weights set deleted_at = now() where id = %L$$, pg_temp.get('ow_id'))) = 0);
select pg_temp.ok('update_weight on the owner''s weight is not_found',
  public.update_weight(pg_temp.get('ow_id')::uuid, '2099-05-01', 1, null)->>'status' = 'not_found');
select pg_temp.ok('delete_weight on the owner''s weight is not_found',
  public.delete_weight(pg_temp.get('ow_id')::uuid)->>'status' = 'not_found');
select pg_temp.ok('second user can''t write a row as the owner',
  pg_temp.err(format($$insert into public.weights (user_id, logical_date, weight_lb) values (%L, '2099-05-03', 1)$$, pg_temp.get('owner'))) = '42501');

-- Back to the owner: their rows are as they were, and they see none of the second user's.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('owner'), 'role', 'authenticated')::text, true);
select pg_temp.ok('the owner''s weight is unchanged',
  (select weight_lb = 180.5 and deleted_at is null from public.weights where id = pg_temp.get('ow_id')::uuid));
select pg_temp.ok('the owner''s action is still live',
  (select undone_at is null from public.actions where id = pg_temp.get('ow_action')::uuid));
select pg_temp.ok('the owner still has their settings rows only',
  (select count(*)::text from public.settings) = pg_temp.get('owner_settings'));
select pg_temp.ok('the owner sees none of the second user''s rows',
  not exists (select 1 from public.weights where user_id <> pg_temp.get('owner')::uuid)
  and not exists (select 1 from public.actions where user_id <> pg_temp.get('owner')::uuid));
