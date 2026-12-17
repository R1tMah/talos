-- Saves a whole dashboard edit session in one transaction: the order, the groups, the per-card
-- stat picks and which trackers are archived. Any failure leaves the old layout as it was.
--
-- save_tracker_group checks one group at a time, so it refuses a card that's still in another
-- group even when the same edit takes it out of that group. This checks the final state instead:
-- after every write, no group holds a group, and no card is in two groups.
--
-- p_groups: the groups to create or change, [{ id, name, icon, member_ids, rows }]. `rows` is
-- stored as given (any JSON object): what goes inside is the app's business.
-- p_removed_group_ids: groups the edit emptied or ungrouped, soft-deleted.
-- p_home_cards: home_cards.rows in full, or null to leave it alone.
-- p_archive / p_unarchive: tabs to archive and to restore, through set_tab_archived.
create function public.save_dashboard_layout(
  p_card_ids text[],
  p_groups jsonb,
  p_removed_group_ids uuid[],
  p_home_cards jsonb,
  p_archive text[],
  p_unarchive text[]
) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_group jsonb;
  v_id uuid;
  v_tab text;
  v_status text;
begin
  if p_card_ids is null then
    raise exception 'no dashboard order';
  end if;
  if jsonb_typeof(coalesce(p_groups, '[]'::jsonb)) <> 'array' then
    raise exception 'groups must be a list';
  end if;

  update public.tracker_groups set deleted_at = now()
    where id = any (coalesce(p_removed_group_ids, '{}')) and deleted_at is null;

  for v_group in select * from jsonb_array_elements(coalesce(p_groups, '[]'::jsonb)) loop
    update public.tracker_groups
      set name = v_group->>'name',
          icon = coalesce(v_group->>'icon', 'grid'),
          member_ids = array(select jsonb_array_elements_text(v_group->'member_ids')),
          rows = coalesce(v_group->'rows', '{}'::jsonb)
      where id = (v_group->>'id')::uuid and deleted_at is null
      returning id into v_id;
    if v_id is null then
      insert into public.tracker_groups (id, name, icon, member_ids, rows)
        values ((v_group->>'id')::uuid, v_group->>'name', coalesce(v_group->>'icon', 'grid'),
                array(select jsonb_array_elements_text(v_group->'member_ids')),
                coalesce(v_group->'rows', '{}'::jsonb));
    end if;
    v_id := null;
  end loop;

  if exists (
    select 1 from public.tracker_groups g, unnest(g.member_ids) m
    where g.user_id = (select auth.uid()) and g.deleted_at is null and m like 'group:%'
  ) then
    raise exception 'a group cannot contain another group';
  end if;
  if exists (
    select 1 from public.tracker_groups g, unnest(g.member_ids) m
    where g.user_id = (select auth.uid()) and g.deleted_at is null
    group by m having count(*) > 1
  ) then
    raise exception 'a card is in more than one group';
  end if;

  if p_home_cards is not null then
    if jsonb_typeof(p_home_cards) <> 'object' then
      raise exception 'home cards must be an object';
    end if;
    update public.home_cards set rows = p_home_cards, updated_at = now()
      where user_id = (select auth.uid());
    if not found then
      raise exception 'no home cards row';
    end if;
  end if;

  foreach v_tab in array coalesce(p_archive, '{}') loop
    v_status := public.set_tab_archived(v_tab, true)->>'status';
    if coalesce(v_status, '') not in ('saved', 'unchanged') then
      raise exception 'could not archive %: %', v_tab, v_status;
    end if;
  end loop;
  foreach v_tab in array coalesce(p_unarchive, '{}') loop
    v_status := public.set_tab_archived(v_tab, false)->>'status';
    if coalesce(v_status, '') not in ('saved', 'unchanged') then
      raise exception 'could not restore %: %', v_tab, v_status;
    end if;
  end loop;

  insert into public.dashboard_order (card_ids) values (p_card_ids)
    on conflict (user_id) do update set card_ids = excluded.card_ids;
end $$;

revoke execute on function public.save_dashboard_layout(text[], jsonb, uuid[], jsonb, text[], text[]) from public, anon;
grant execute on function public.save_dashboard_layout(text[], jsonb, uuid[], jsonb, text[], text[]) to authenticated;
