-- Delete account: a user removes their own rows and files, for real.
--
-- The one deliberate exception to "soft delete only": the owner asked that a friend who leaves
-- the beta takes their data with them. Nothing else hard-deletes.
--
-- The server route (app/api/account/delete) runs, in order: revoke Google and Plaid at their end,
-- remove the user's files (account_storage_paths lists them), delete_account_rows, then the auth
-- user (admin API). Each step can be run again: a retry after a failure finds less to do.
-- Both functions are security definer and service_role only, so each filters by p_user itself,
-- and both refuse the owner.

-- Owner-visible log, one row per deleted user. No personal data: the user's id (now pointing
-- at nothing), when, and how many rows and files went. Named deleted_user, not user_id, on
-- purpose: delete_account_rows clears every public table with a user_id column, and a retry
-- would otherwise erase the log of the first attempt. It has no user_id because the user it
-- describes no longer exists; only the owner reads it.
create table public.account_deletions (
  deleted_user uuid primary key,
  rows_deleted jsonb not null default '{}'::jsonb,
  files_deleted integer not null default 0,
  rows_deleted_at timestamptz,
  auth_deleted_at timestamptz
);

alter table public.account_deletions enable row level security;
create policy account_deletions_owner_read on public.account_deletions for select to authenticated
  using ((select public.is_owner()));
grant select on public.account_deletions to authenticated;
grant all on public.account_deletions to service_role;

-- Every file of the user's, in any bucket: everything under {user_id}/ (phase 3's per-user
-- folders, 20261212100000_user_storage). Old-path files (no user folder) were all written by the
-- owner, who can't be deleted, so they never belong to a deleted user.
create function public.account_storage_paths(p_user uuid)
returns table (bucket text, path text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where p_user is not null
    and not public.is_owner_user(p_user)
    and o.name like p_user::text || '/%'
  order by 1, 2
$$;

revoke execute on function public.account_storage_paths(uuid) from public, anon, authenticated;
grant execute on function public.account_storage_paths(uuid) to service_role;

-- Deletes every row with user_id = p_user in every public table, and returns the count per
-- table. The tables are found at run time, so a table added later is covered without a change
-- here. Foreign keys between them decide an order; rather than compute it, each pass tries every
-- table that still has rows, and a delete that a reference blocks (23503) is undone and tried
-- again next pass, after its children are gone. Passes repeat until one deletes nothing, which
-- also catches rows a delete trigger writes back (phases' targets_changed refills
-- daily_targets). One transaction: if any row is left, it raises and nothing is deleted.
create function public.delete_account_rows(p_user uuid, p_files integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tables text[];
  v_counts jsonb := '{}'::jsonb;
  v_t text;
  v_n bigint;
  v_pass_deleted bigint;
  v_left text[] := '{}';
begin
  if p_user is null then
    raise exception 'delete_account_rows: no user' using errcode = '22004';
  end if;
  if public.is_owner_user(p_user) then
    raise exception 'The owner''s account can''t be deleted' using errcode = '42501';
  end if;

  select array_agg(c.relname::text order by c.relname) into v_tables
  from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition;

  loop
    v_pass_deleted := 0;
    foreach v_t in array v_tables loop
      begin
        execute format('delete from public.%I where user_id = $1', v_t) using p_user;
        get diagnostics v_n = row_count;
        if v_n > 0 then
          v_pass_deleted := v_pass_deleted + v_n;
          v_counts := jsonb_set(v_counts, array[v_t], to_jsonb(coalesce((v_counts ->> v_t)::bigint, 0) + v_n));
        end if;
      exception when foreign_key_violation then
        null;
      end;
    end loop;
    exit when v_pass_deleted = 0;
  end loop;

  foreach v_t in array v_tables loop
    execute format('select count(*) from public.%I where user_id = $1', v_t) into v_n using p_user;
    if v_n > 0 then
      v_left := v_left || format('%s (%s)', v_t, v_n);
    end if;
  end loop;
  if cardinality(v_left) > 0 then
    raise exception 'Rows left after deleting: %', array_to_string(v_left, ', ') using errcode = 'P0001';
  end if;

  insert into public.account_deletions (deleted_user, rows_deleted, files_deleted, rows_deleted_at)
  values (p_user, v_counts, greatest(coalesce(p_files, 0), 0), now())
  on conflict (deleted_user) do update set
    rows_deleted = (
      select coalesce(jsonb_object_agg(k, coalesce((account_deletions.rows_deleted ->> k)::bigint, 0) + coalesce((excluded.rows_deleted ->> k)::bigint, 0)), '{}'::jsonb)
      from (select jsonb_object_keys(account_deletions.rows_deleted || excluded.rows_deleted) as k) keys
    ),
    files_deleted = account_deletions.files_deleted + excluded.files_deleted,
    rows_deleted_at = excluded.rows_deleted_at;

  return v_counts;
end;
$$;

revoke execute on function public.delete_account_rows(uuid, integer) from public, anon, authenticated;
grant execute on function public.delete_account_rows(uuid, integer) to service_role;
