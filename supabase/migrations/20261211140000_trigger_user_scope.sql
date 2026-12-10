-- Triggers act for the row's user, not the caller. A service-key write has no auth.uid(), and
-- default_user_id() fell back to the owner until 20261211130000, so these triggers rewrote the
-- owner's daily targets and closed the owner's to-apply entries when another user's row came
-- in. Each one now takes its user from NEW (or OLD), and its today from that user's timezone.
-- The one-argument functions stay, for callers with a session, and delegate.

create or replace function public.user_today(p_user uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone s.timezone - interval '4 hours')::date from public.settings s where s.user_id = p_user
$$;

create or replace function public.owner_today()
returns date
language sql
stable
set search_path = ''
as $$
  select public.user_today((select public.default_user_id()))
$$;

create or replace function public.live_targets_of(p_user uuid, p_date date)
returns table (calorie_target integer, protein_target_g integer)
language sql
stable
set search_path = ''
as $$
  select coalesce(p.calorie_target, s.calorie_target), coalesce(p.protein_target_g, s.protein_target_g)
  from public.settings s
  left join lateral (
    select ph.calorie_target, ph.protein_target_g
    from public.phases ph
    where ph.user_id = s.user_id and ph.deleted_at is null
      and ph.start_date <= p_date
      and (ph.end_date is null or ph.end_date >= p_date)
    order by ph.start_date desc
    limit 1
  ) p on true
  where s.user_id = p_user
$$;

create or replace function public.live_targets_for(p_date date)
returns table (calorie_target integer, protein_target_g integer)
language sql
stable
set search_path = ''
as $$
  select * from public.live_targets_of((select public.default_user_id()), p_date)
$$;

create or replace function public.restore_targets_of(p_user uuid, p_from date)
returns void
language sql
set search_path = ''
as $$
  delete from public.daily_targets where user_id = p_user and logical_date >= p_from;
  insert into public.daily_targets (user_id, logical_date, calorie_target, protein_target_g)
  select p_user, f.logical_date, l.calorie_target, l.protein_target_g
  from (select distinct logical_date from public.food_log
        where user_id = p_user and deleted_at is null and logical_date >= p_from) f
  cross join lateral public.live_targets_of(p_user, f.logical_date) l;
$$;

create or replace function public.restore_targets_from(p_from date)
returns void
language sql
set search_path = ''
as $$
  select public.restore_targets_of((select public.default_user_id()), p_from);
$$;

-- Per row now, so it knows whose targets changed. Phases and settings change a row at a time.
create or replace function public.targets_changed()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
begin
  perform public.restore_targets_of(v_user, public.user_today(v_user));
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    perform public.restore_targets_of(old.user_id, public.user_today(old.user_id));
  end if;
  return null;
end;
$$;

drop trigger phases_targets_changed on public.phases;
create trigger phases_targets_changed
after insert or update or delete on public.phases
for each row execute function public.targets_changed();

drop trigger settings_targets_changed on public.settings;
create trigger settings_targets_changed
after update of calorie_target, protein_target_g on public.settings
for each row execute function public.targets_changed();

create or replace function public.food_log_store_targets()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is null then
    insert into public.daily_targets (user_id, logical_date, calorie_target, protein_target_g)
    select new.user_id, new.logical_date, l.calorie_target, l.protein_target_g
    from public.live_targets_of(new.user_id, new.logical_date) l
    on conflict (user_id, logical_date) do nothing;
  end if;
  return null;
end;
$$;

create or replace function public.application_status_name_of(p_user uuid, p_status text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when exists (select 1 from public.application_statuses
                 where user_id = p_user and name = p_status and deleted_at is null) then p_status
    else coalesce(
      (select name from public.application_statuses
       where user_id = p_user and deleted_at is null and key = case p_status
         when 'Applied' then 'applied' when 'OA Stage' then 'oa' when 'Interview' then 'interview'
         when 'Offer' then 'offer' when 'Rejected' then 'rejected' end),
      p_status)
  end
$$;

create or replace function public.application_status_name(p_status text)
returns text
language sql
stable
set search_path = ''
as $$
  select public.application_status_name_of((select public.default_user_id()), p_status)
$$;

create or replace function public.application_status_on_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.status := public.application_status_name_of(new.user_id, new.status);
  return new;
end;
$$;

-- Same as 20261201100000_extension, apart from matching only the new row's user's entries.
create or replace function public.carry_job_description()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_open public.application_reminders[];
  v_pick public.application_reminders;
  v_chosen uuid := nullif(current_setting('talos.applying_reminder', true), '')::uuid;
begin
  if new.job_description is not null and new.posting_url is not null and new.reminder_id is not null then
    return new;
  end if;

  select coalesce(array_agg(r order by r.created_at desc), '{}') into v_open
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.user_id = new.user_id and r.deleted_at is null and a.id is null
    and lower(btrim(r.company)) = lower(btrim(new.company));

  if v_chosen is not null then
    select x.* into v_pick from unnest(v_open) x where x.id = v_chosen;
  end if;
  if v_pick.id is null then
    select x.* into v_pick
    from unnest(v_open) x
    where lower(btrim(x.position)) = lower(btrim(coalesce(new.position, '')))
    limit 1;
  end if;
  -- The company-only guess, except for an extension capture that found no matching item
  -- (talos.exact_capture): that's a different job at the same company.
  if v_pick.id is null and cardinality(v_open) = 1 and coalesce(current_setting('talos.exact_capture', true), '') <> 'on' then
    v_pick := v_open[1];
  end if;

  if v_pick.id is not null then
    if new.job_description is null and btrim(coalesce(v_pick.job_description, '')) <> '' then
      new.job_description := v_pick.job_description;
      new.job_description_updated_at := v_pick.job_description_updated_at;
    end if;
    if new.posting_url is null then
      new.posting_url := v_pick.posting_url;
    end if;
    if new.reminder_id is null then
      new.reminder_id := v_pick.reminder_id;
    end if;
  end if;
  return new;
end;
$$;

-- Same as the latest definition (20261208150000_job_attachments), apart from matching only the
-- new row's user's entries and files, and logging its actions as that user.
create or replace function public.close_apply_reminders()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_open public.application_reminders[];
  v_ids uuid[];
  v_old_apps uuid[];
  v_before public.application_resumes;
  v_row public.application_resumes;
  v_dupe boolean;
  v_att_before public.job_attachments;
  v_att public.job_attachments;
  v_exact boolean := coalesce(current_setting('talos.exact_capture', true), '') = 'on';
begin
  select coalesce(array_agg(r), '{}') into v_open
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.user_id = new.user_id and r.deleted_at is null and a.id is null
    and lower(btrim(r.company)) = lower(btrim(new.company));

  -- Same position, or the only open reminder for that company (not for an exact capture).
  select coalesce(array_agg(x.id), '{}'),
         coalesce(array_agg(x.application_id) filter (where x.application_id is not null), '{}')
    into v_ids, v_old_apps
  from unnest(v_open) x
  where lower(btrim(x.position)) = lower(btrim(coalesce(new.position, ''))) or (cardinality(v_open) = 1 and not v_exact);

  if cardinality(v_ids) = 0 then
    return new;
  end if;

  -- Lock the reminders before reading their files: a snapshot or attachment being saved to
  -- one of them right now (save_resume_snapshot and job_attachment_parent hold a share lock on
  -- it) commits first, and the selects below, later statements, then see and move it too.
  perform 1 from public.application_reminders r where r.id = any (v_ids) order by r.id for update;

  for v_before in
    select f.* from public.application_resumes f
    where f.user_id = new.user_id and (f.reminder_id = any (v_ids) or f.application_id = any (v_old_apps))
    order by f.created_at, f.id
    for update
  loop
    v_dupe := v_before.deleted_at is null and v_before.tex_hash is not null
      and exists (select 1 from public.application_resumes o
                  where o.application_id = new.id and o.deleted_at is null and o.tex_hash = v_before.tex_hash);

    update public.application_resumes
    set application_id = new.id, reminder_id = null,
        deleted_at = case when v_dupe then now() else deleted_at end
    where id = v_before.id
    returning * into v_row;

    insert into public.actions (user_id, tool, table_name, row_id, before, after)
    values (new.user_id, 'apply', 'application_resumes', v_before.id, to_jsonb(v_before), to_jsonb(v_row));
  end loop;

  for v_att_before in
    select f.* from public.job_attachments f
    where f.user_id = new.user_id and (f.reminder_id = any (v_ids) or f.application_id = any (v_old_apps))
    order by f.created_at, f.id
    for update
  loop
    update public.job_attachments
    set application_id = new.id, reminder_id = null
    where id = v_att_before.id
    returning * into v_att;

    insert into public.actions (user_id, tool, table_name, row_id, before, after)
    values (new.user_id, 'apply', 'job_attachments', v_att_before.id, to_jsonb(v_att_before), to_jsonb(v_att));
  end loop;

  update public.application_reminders r
  set application_id = new.id
  where r.id = any (v_ids);

  return new;
end;
$$;
