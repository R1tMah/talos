-- Move first_log to the final step of onboarding (after 'finish' / device setup).
-- Latest definition of record_first_log: 20261213120000_onboarding_devices.sql.
-- Logging the first entry while on 'first_log' now completes onboarding ('done', stamping done_at)
-- instead of moving to 'finish'. Nobody else moves: not backward from 'done', and not forward
-- from earlier steps.

create or replace function public.record_first_log(p_path text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row public.onboarding;
begin
  if v_user is null then
    raise exception 'record_first_log: no user' using errcode = '42501';
  end if;
  insert into public.onboarding (user_id) values (v_user) on conflict (user_id) do nothing;
  update public.onboarding set
    path = p_path,
    first_log_at = coalesce(first_log_at, now()),
    done_at = case when step = 'first_log' then coalesce(done_at, now()) else done_at end,
    step = case when step = 'first_log' then 'done' else step end
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.record_first_log(text) from public, anon;
grant execute on function public.record_first_log(text) to authenticated;
