-- Custom tracker groups: several dashboard cards shown as one card on Home and one page with a
-- switch. Grouping only changes where trackers are shown; no tracker data moves.
-- On the dashboard a group is the card id `group:<uuid>` in dashboard_order.card_ids.

create table public.tracker_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  name text not null check (length(btrim(name)) between 1 and 40),
  icon text not null default 'grid',
  member_ids text[] not null check (cardinality(member_ids) >= 1),
  -- The member rows picked for the group's Home card: { "<card id>": ["<row key>", …] }.
  -- A card that's absent shows its first row.
  rows jsonb not null default '{}'::jsonb check (jsonb_typeof(rows) = 'object'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index tracker_groups_user_idx on public.tracker_groups (user_id, created_at) where deleted_at is null;

alter table public.tracker_groups enable row level security;
grant select on public.tracker_groups to authenticated;
create policy read_groups on public.tracker_groups for select to authenticated
  using (user_id = (select auth.uid()));

-- Writes go through these two functions, which are security invoker, so RLS applies inside them.
-- Each also writes dashboard_order in the same transaction, so a failure never leaves cards
-- nowhere: the group and the order change together or not at all.
grant insert (id, name, icon, member_ids, rows), update (name, icon, member_ids, rows, deleted_at)
  on public.tracker_groups to authenticated;
create policy create_groups on public.tracker_groups for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy change_groups on public.tracker_groups for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.save_tracker_group(
  p_id uuid, p_name text, p_icon text, p_member_ids text[], p_rows jsonb, p_card_ids text[]
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  if exists (select 1 from unnest(p_member_ids) m where m like 'group:%') then
    raise exception 'a group cannot contain another group';
  end if;
  -- A card belongs to at most one group.
  if exists (
    select 1 from public.tracker_groups g
    where g.deleted_at is null and g.id <> p_id and g.member_ids && p_member_ids
  ) then
    raise exception 'a card is already in another group';
  end if;

  update public.tracker_groups
    set name = p_name, icon = p_icon, member_ids = p_member_ids, rows = p_rows
    where id = p_id and deleted_at is null
    returning id into v_id;
  if v_id is null then
    insert into public.tracker_groups (id, name, icon, member_ids, rows)
      values (p_id, p_name, p_icon, p_member_ids, p_rows)
      returning id into v_id;
  end if;

  insert into public.dashboard_order (card_ids) values (p_card_ids)
    on conflict (user_id) do update set card_ids = excluded.card_ids;
  return v_id;
end $$;

create function public.ungroup_tracker_group(p_id uuid, p_card_ids text[])
returns void
language plpgsql security invoker set search_path = public as $$
begin
  update public.tracker_groups set deleted_at = now() where id = p_id and deleted_at is null;
  if not found then
    raise exception 'no such group';
  end if;
  insert into public.dashboard_order (card_ids) values (p_card_ids)
    on conflict (user_id) do update set card_ids = excluded.card_ids;
end $$;

revoke execute on function public.save_tracker_group(uuid, text, text, text[], jsonb, text[]) from public, anon;
revoke execute on function public.ungroup_tracker_group(uuid, text[]) from public, anon;
grant execute on function public.save_tracker_group(uuid, text, text, text[], jsonb, text[]) to authenticated;
grant execute on function public.ungroup_tracker_group(uuid, text[]) to authenticated;
