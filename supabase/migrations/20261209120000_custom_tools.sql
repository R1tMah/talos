-- Custom connector tools: tools Claude writes from a conversation ("I can't undo X, make me a
-- tool for it"), served by the MCP connector next to the code tools in lib/connector.
--
-- A tool is a row here plus a PL/pgSQL function in the custom_tools schema. Claude can only
-- add rows with status 'proposed' (propose_tool, through the service role). Nothing runs until
-- the owner reads the SQL in Settings > Custom tools and enables it: apply_custom_tool, which
-- only the owner can call, creates the function. Each change is a new version, so a bad one
-- is rolled back by enabling the one before.
--
-- Two limits hold whatever a tool's body says:
--  * apply_custom_tool quotes the body as one string literal, so it creates exactly one
--    function, custom_tools.<name>(p_args jsonb), and nothing else.
--  * The function runs as the caller, the service role, which reads and writes the data
--    (as every connector tool already does) but owns none of TALOS's tables, so it can't alter or drop them.

create schema custom_tools;
revoke all on schema custom_tools from public;
grant usage on schema custom_tools to service_role;

create table public.custom_tools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name ~ '^[a-z][a-z0-9_]{2,47}$'),
  version int not null check (version > 0),
  title text not null check (length(btrim(title)) between 1 and 80),
  description text not null check (length(btrim(description)) between 1 and 4000),
  input_schema jsonb not null check (jsonb_typeof(input_schema) = 'object' and input_schema->>'type' = 'object'),
  read_only boolean not null,
  body text not null check (length(body) between 1 and 50000),
  -- The owner's words that asked for this version.
  why text,
  status text not null default 'proposed' check (status in ('proposed', 'live', 'retired', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (name, version)
);

create unique index custom_tools_one_live_idx on public.custom_tools (name) where status = 'live';

alter table public.custom_tools enable row level security;
revoke all on public.custom_tools from anon, authenticated, service_role;
grant select on public.custom_tools to authenticated;
create policy owner_read on public.custom_tools for select to authenticated using ((select public.is_owner()));
-- The connector proposes and reads. It can't set status, so a row it writes is always a
-- proposal, and it can't change a row once written: only the owner's functions below do.
grant select on public.custom_tools to service_role;
grant insert (name, version, title, description, input_schema, read_only, body, why) on public.custom_tools to service_role;

-- The owner enables a version: proposed, or retired (a rollback). Its body replaces the name's
-- function, and any other live version of the name is retired. A body that doesn't compile
-- changes nothing and comes back as invalid with Postgres's message.
create function public.apply_custom_tool(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.custom_tools;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  select * into v from public.custom_tools where id = p_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v.status not in ('proposed', 'retired') then
    return jsonb_build_object('status', 'invalid', 'detail', format('This version is %s.', v.status));
  end if;

  begin
    execute format(
      'create or replace function custom_tools.%I(p_args jsonb) returns jsonb language plpgsql set search_path = '''' as %L',
      v.name, v.body);
  exception when others then
    return jsonb_build_object('status', 'invalid', 'detail', sqlerrm);
  end;
  execute format('revoke all on function custom_tools.%I(jsonb) from public', v.name);
  execute format('grant execute on function custom_tools.%I(jsonb) to service_role', v.name);

  update public.custom_tools set status = 'retired', decided_at = now() where name = v.name and status = 'live';
  update public.custom_tools set status = 'live', decided_at = now() where id = v.id;
  return jsonb_build_object('status', 'saved', 'name', v.name, 'version', v.version);
end;
$$;

create function public.reject_custom_tool(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  update public.custom_tools set status = 'rejected', decided_at = now() where id = p_id and status = 'proposed';
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  return jsonb_build_object('status', 'saved');
end;
$$;

-- Off: the live version is retired and its function dropped. Enabling any version brings it back.
create function public.turn_off_custom_tool(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  update public.custom_tools set status = 'retired', decided_at = now() where name = p_name and status = 'live';
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  execute format('drop function if exists custom_tools.%I(jsonb)', p_name);
  return jsonb_build_object('status', 'saved');
end;
$$;

-- Whether a body compiles, for propose_tool to report before the owner sees it: null when it
-- does, else Postgres's message. The function is created inside a block that always fails,
-- so it never survives the call; creating a PL/pgSQL function doesn't run its body.
create function public.check_custom_tool_body(p_body text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    execute format(
      'create function custom_tools.%I(p_args jsonb) returns jsonb language plpgsql set search_path = '''' as %L',
      'check_' || replace(gen_random_uuid()::text, '-', ''), p_body);
    raise exception 'custom_tools:compiled';
  exception when others then
    if sqlerrm = 'custom_tools:compiled' then
      return null;
    end if;
    return sqlerrm;
  end;
end;
$$;

-- The connector calls a live tool through here: PostgREST only reaches the public schema.
-- Security invoker, so the tool runs as the service role (see the top of this file).
create function public.run_custom_tool(p_name text, p_args jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not exists (select 1 from public.custom_tools where name = p_name and status = 'live') then
    return jsonb_build_object('status', 'refused', 'reason', format('%s isn''t a live custom tool.', p_name), 'code', 'unknown_tool');
  end if;
  execute format('select custom_tools.%I($1)', p_name) into v using coalesce(p_args, '{}'::jsonb);
  return v;
end;
$$;

-- What Claude needs to write a body: the public tables and views with their columns, and the
-- public functions with their arguments. A filter narrows both to names containing it.
create function public.talos_schema(p_filter text default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'tables', coalesce((
      select jsonb_object_agg(table_name, cols)
      from (
        select c.table_name,
               string_agg(c.column_name || ' ' || c.data_type || case when c.is_nullable = 'NO' then ' not null' else '' end,
                          ', ' order by c.ordinal_position) as cols
        from information_schema.columns c
        where c.table_schema = 'public' and (p_filter is null or c.table_name ilike '%' || p_filter || '%')
        group by c.table_name
      ) t
    ), '{}'::jsonb),
    'functions', coalesce((
      select jsonb_agg(p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ') → ' || pg_catalog.pg_get_function_result(p.oid)
                       order by p.proname)
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype
        and (p_filter is null or p.proname ilike '%' || p_filter || '%')
    ), '[]'::jsonb)
  )
$$;

revoke execute on function
  public.apply_custom_tool(uuid),
  public.reject_custom_tool(uuid),
  public.turn_off_custom_tool(text)
from public, anon, service_role;
grant execute on function
  public.apply_custom_tool(uuid),
  public.reject_custom_tool(uuid),
  public.turn_off_custom_tool(text)
to authenticated;

revoke execute on function
  public.check_custom_tool_body(text),
  public.run_custom_tool(text, jsonb),
  public.talos_schema(text)
from public, anon, authenticated;
grant execute on function
  public.check_custom_tool_body(text),
  public.run_custom_tool(text, jsonb),
  public.talos_schema(text)
to service_role;
