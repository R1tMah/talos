-- The Friday "Update your work journal" reminder becomes one of the owner's recurring reminders
-- (weekly on Friday), so it's edited on the Recurring Reminders screen instead of in a migration.
-- Its pg_cron job goes, and add_scheduled_reminder with it once no job calls it.
--
-- Safe to re-run, and safe where the owner, the rule or the job doesn't exist (staging). Not
-- logged in public.actions: the owner didn't make this rule, so Undo shouldn't take it away.
-- An open copy the old job made is linked to the rule, so it keeps blocking the next one.

do $$
declare
  v_owner constant uuid := '440421a2-aa8b-4990-875e-f1433dd8be01';
  v_body constant text := 'Update your work journal';
  v_rule uuid;
  v_today date;
begin
  if exists (select 1 from auth.users where id = v_owner) then
    select id into v_rule from public.recurring_reminders
    where user_id = v_owner and body = v_body and deleted_at is null
    order by created_at limit 1;
    if v_rule is null then
      v_today := coalesce(public.user_today(v_owner), current_date);
      insert into public.recurring_reminders (user_id, body, repeats, weekdays, start_date, saved_on)
      values (v_owner, v_body, 'weekly', '{5}', v_today, v_today)
      returning id into v_rule;
    end if;

    insert into public.recurring_reminder_occurrences (user_id, recurring_id, occurrence, reminder_id)
    select v_owner, v_rule, coalesce(r.due_date, r.noted_date), r.id
    from public.reminders r
    where r.user_id = v_owner and r.body = v_body and r.done_at is null and r.deleted_at is null
      and not exists (select 1 from public.recurring_reminder_occurrences o where o.reminder_id = r.id)
    on conflict (user_id, recurring_id, occurrence) do nothing;
  end if;

  if exists (select 1 from cron.job where jobname = 'friday-work-journal') then
    perform cron.unschedule('friday-work-journal');
  end if;
  if not exists (select 1 from cron.job where command like '%add_scheduled_reminder%') then
    drop function if exists public.add_scheduled_reminder(text, uuid);
  end if;
end;
$$;
