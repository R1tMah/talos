-- Effective-dated optional macro targets. Existing calorie and protein targets retain their history.
create table public.macro_targets (
  user_id uuid not null default public.default_user_id() references auth.users(id),
  effective_on date not null,
  carbs_g integer check (carbs_g > 0),
  fat_g integer check (fat_g > 0),
  primary key (user_id, effective_on)
);

alter table public.macro_targets enable row level security;
grant select, insert, update on public.macro_targets to authenticated;
create policy own_macro_targets on public.macro_targets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.set_macro_targets(p_date date, p_carbs_g integer, p_fat_g integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_before public.macro_targets;
  v_after public.macro_targets;
begin
  perform pg_advisory_xact_lock(hashtextextended('macro_targets:' || auth.uid()::text, 0));
  select * into v_before from public.macro_targets
  where user_id = auth.uid() and effective_on <= p_date
  order by effective_on desc limit 1;

  if v_before.carbs_g is not distinct from p_carbs_g and v_before.fat_g is not distinct from p_fat_g then
    return jsonb_build_object('status', 'unchanged');
  end if;

  insert into public.macro_targets (effective_on, carbs_g, fat_g)
  values (p_date, p_carbs_g, p_fat_g)
  on conflict (user_id, effective_on) do update set carbs_g = excluded.carbs_g, fat_g = excluded.fat_g
  returning * into v_after;

  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'macro_targets', null, to_jsonb(v_before), to_jsonb(v_after));
  return jsonb_build_object('status', 'saved');
end;
$$;

revoke execute on function public.set_macro_targets(date, integer, integer) from public, anon;
grant execute on function public.set_macro_targets(date, integer, integer) to authenticated;
