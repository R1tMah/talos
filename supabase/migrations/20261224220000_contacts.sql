-- Recruiting 9F: contacts. A lightweight, private place to remember people met during a job
-- search, what was said and when, and the next planned follow-up. Not a CRM: no pipelines,
-- scores, targets, imports or anything sent. The contract is docs/recruiting/contacts-contract.md.
--
--   contacts               a person the user added by hand. reminder_id is the next planned
--                          follow-up: an ordinary public.reminders row, as applications.reminder_id
--                          is a job's next action. It's "next" only while that reminder is open.
--   contact_opportunities  one contact <-> one opportunity (contract §4: opportunity_id() at insert,
--                          read back through opportunity_id(stored), so applying moves nothing).
--                          At most one live link per contact and opportunity.
--   contact_interactions   a dated conversation or outreach the user records. "Last contact" is
--                          the latest live one's date, always derived, never stored.
--
-- Nothing existing changes: public.reminders, add_reminder, update_reminder, complete_reminder,
-- dismiss_reminder and open_reminders are called as they are, never altered. No backfill.
--
-- Same conventions as the document library: security-invoker writes returning
-- { status: 'saved', row, action_id, action_ids } (action_ids in the order written, action_id the
-- last; undo them newest first) | { status: 'not_found' } (also the cross-user guard) |
-- { status: 'invalid', detail } | link only: { status: 'already_linked', row }. Every function takes
-- a trailing p_tool default 'manual'. Soft delete only; no DELETE grant.
--
-- Privacy: contacts are the user's own notes about other people. No chat tool, MCP tool,
-- connector, review packet, weekly email or AI path reads these tables; errors name ids and tables
-- only, and Undo describes rows by kind, never by a name.

-- ==== Tables ================================================================================
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  name text not null check (name = btrim(name) and name ~ '\S' and length(name) <= 200),
  organization text check (organization = btrim(organization) and organization ~ '\S' and length(organization) <= 200),
  role text check (role = btrim(role) and role ~ '\S' and length(role) <= 200),
  kind text check (kind in ('recruiter', 'referral', 'alumni', 'hiring_manager', 'other')),
  -- Ways of reaching them: shape checks only. Never verified, and nothing ever sends to them.
  email text check (email ~ '^[^\s@]+@[^\s@]+$' and length(email) <= 320),
  phone text check (phone ~ '[0-9].*[0-9].*[0-9]' and phone !~ '[\r\n]' and phone = btrim(phone) and length(phone) <= 50),
  link text check (link ~ '^\S+$' and length(link) <= 2048),
  -- The user's own words, verbatim.
  notes text check (notes ~ '\S' and length(notes) <= 20000),
  reminder_id uuid references public.reminders (id),
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index contacts_user on public.contacts (user_id, updated_at desc);

create table public.contact_opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  contact_id uuid not null references public.contacts (id),
  -- A to-apply or application id (contract §4), so no foreign key.
  opportunity_id uuid not null,
  relationship text check (relationship = btrim(relationship) and relationship ~ '\S' and length(relationship) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- The "no duplicate links" rule for ids as stored. Two stored ids that resolve to one opportunity
-- (to-apply rows one application absorbed) are caught by link_contact_opportunity, which compares
-- resolved ids under a lock on the contact.
create unique index contact_opportunities_live on public.contact_opportunities (user_id, contact_id, opportunity_id)
  where deleted_at is null;
create index contact_opportunities_opportunity on public.contact_opportunities (user_id, opportunity_id);

create table public.contact_interactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  contact_id uuid not null references public.contacts (id),
  occurred_on date not null,
  kind text not null check (kind in ('message_sent', 'message_received', 'call', 'meeting', 'coffee_chat', 'other')),
  summary text check (summary ~ '\S' and length(summary) <= 20000),
  -- Optional, as contact_opportunities stores it.
  opportunity_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index contact_interactions_contact on public.contact_interactions (contact_id, occurred_on desc);
create index contact_interactions_user on public.contact_interactions (user_id, occurred_on desc);

-- ==== Access: own rows only, no DELETE =======================================================
alter table public.contacts enable row level security;
alter table public.contact_opportunities enable row level security;
alter table public.contact_interactions enable row level security;
revoke all on public.contacts, public.contact_opportunities, public.contact_interactions from anon, authenticated;
grant select, insert, update on public.contacts, public.contact_opportunities, public.contact_interactions to authenticated;
create policy owner_all on public.contacts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.contact_opportunities for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.contact_interactions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ==== Integrity triggers ======================================================================
-- Foreign keys are checked without RLS, so a direct write could name another user's reminder,
-- contact or opportunity. These run as the caller, so RLS hides other users' rows and the
-- reference is refused. A reference only has to resolve when it's set or changed: Undo writes
-- back rows whose references were valid when written.

create function public.contact_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reminder_id is not null and new.reminder_id is distinct from (case when tg_op = 'UPDATE' then old.reminder_id end)
     and not exists (select 1 from public.reminders r where r.id = new.reminder_id and r.user_id = new.user_id) then
    raise exception 'contacts: reminder % not found', new.reminder_id using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and (new.user_id, new.created_at) is distinct from (old.user_id, old.created_at) then
    raise exception 'contacts %: owner and creation time can''t change', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger contacts_guard
before insert or update on public.contacts
for each row execute function public.contact_guard();

-- Links and interactions: the contact must be the caller's; the opportunity must resolve for
-- the caller when set or changed. A link's contact and opportunity never change after insert
-- (unlink and link again instead); an interaction's contact never changes.
create function public.contact_child_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.contacts c where c.id = new.contact_id and c.user_id = new.user_id) then
      raise exception '%: contact % not found', tg_table_name, new.contact_id using errcode = '23503';
    end if;
  elsif (new.contact_id, new.user_id, new.created_at) is distinct from (old.contact_id, old.user_id, old.created_at)
        or (tg_table_name = 'contact_opportunities' and new.opportunity_id is distinct from old.opportunity_id) then
    raise exception '% %: its contact and opportunity can''t change', tg_table_name, old.id using errcode = '23514';
  end if;
  if new.opportunity_id is not null
     and new.opportunity_id is distinct from (case when tg_op = 'UPDATE' then old.opportunity_id end)
     and public.opportunity_id(new.opportunity_id) is null then
    raise exception '%: opportunity % not found', tg_table_name, new.opportunity_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger contact_opportunities_guard
before insert or update on public.contact_opportunities
for each row execute function public.contact_child_guard();

create trigger contact_interactions_guard
before insert or update on public.contact_interactions
for each row execute function public.contact_child_guard();

-- ==== Shared checks ===========================================================================
-- Trims what the table stores trimmed, and says what's wrong in a sentence to show, or null.
-- Internal: add_contact and update_contact call it with the caller's values.
create function public.contact_fields_problem(p_name text, p_organization text, p_role text, p_kind text,
                                              p_email text, p_phone text, p_link text, p_notes text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name is null then 'A name is required.'
    when length(p_name) > 200 then 'The name is over 200 characters.'
    when length(p_organization) > 200 then 'The organization is over 200 characters.'
    when length(p_role) > 200 then 'The role is over 200 characters.'
    when p_kind is not null and p_kind not in ('recruiter', 'referral', 'alumni', 'hiring_manager', 'other') then 'Pick a kind of contact.'
    when p_email !~ '^[^\s@]+@[^\s@]+$' or length(p_email) > 320 then 'That doesn''t look like an email address.'
    when p_phone !~ '[0-9].*[0-9].*[0-9]' or p_phone ~ '[\r\n]' or length(p_phone) > 50 then 'That doesn''t look like a phone number.'
    when p_link !~ '^\S+$' or length(p_link) > 2048 then 'A link can''t have spaces or be over 2,048 characters.'
    when length(p_notes) > 20000 then 'The notes are over 20,000 characters.'
  end
$$;

-- '' and whitespace-only become null; everything else is trimmed.
create function public.contact_clean(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(p, E' \t\r\n'), '')
$$;

-- ==== Contacts ================================================================================
create function public.add_contact(
  p_name text,
  p_organization text default null,
  p_role text default null,
  p_kind text default null,
  p_email text default null,
  p_phone text default null,
  p_link text default null,
  p_notes text default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_notes text := case when p_notes ~ '\S' then p_notes end;
  v_problem text := public.contact_fields_problem(public.contact_clean(p_name), public.contact_clean(p_organization),
    public.contact_clean(p_role), p_kind, public.contact_clean(p_email), public.contact_clean(p_phone),
    public.contact_clean(p_link), v_notes);
  v_row public.contacts;
  v_action uuid;
begin
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  insert into public.contacts (name, organization, role, kind, email, phone, link, notes)
  values (public.contact_clean(p_name), public.contact_clean(p_organization), public.contact_clean(p_role), p_kind,
          public.contact_clean(p_email), public.contact_clean(p_phone), public.contact_clean(p_link), v_notes)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contacts', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Saves every field as given (the edit sheet sends them all): null or blank clears an optional
-- one. Archived contacts can be edited; removed ones can't. Unchanged: no action.
create function public.update_contact(
  p_contact_id uuid,
  p_name text,
  p_organization text,
  p_role text,
  p_kind text,
  p_email text,
  p_phone text,
  p_link text,
  p_notes text,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_notes text := case when p_notes ~ '\S' then p_notes end;
  v_problem text := public.contact_fields_problem(public.contact_clean(p_name), public.contact_clean(p_organization),
    public.contact_clean(p_role), p_kind, public.contact_clean(p_email), public.contact_clean(p_phone),
    public.contact_clean(p_link), v_notes);
  v_before public.contacts;
  v_row public.contacts;
  v_action uuid;
begin
  select * into v_before from public.contacts where id = p_contact_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if (v_before.name, v_before.organization, v_before.role, v_before.kind, v_before.email, v_before.phone, v_before.link, v_before.notes)
     is not distinct from
     (public.contact_clean(p_name), public.contact_clean(p_organization), public.contact_clean(p_role), p_kind,
      public.contact_clean(p_email), public.contact_clean(p_phone), public.contact_clean(p_link), v_notes) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  update public.contacts
  set name = public.contact_clean(p_name), organization = public.contact_clean(p_organization), role = public.contact_clean(p_role),
      kind = p_kind, email = public.contact_clean(p_email), phone = public.contact_clean(p_phone),
      link = public.contact_clean(p_link), notes = v_notes, updated_at = now()
  where id = p_contact_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contacts', p_contact_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Archive (p_archived true) or unarchive. Links, interactions and an open follow-up stay as they
-- are: the reminder keeps showing on Reminders. Unchanged: no action.
create function public.archive_contact(p_contact_id uuid, p_archived boolean default true, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.contacts;
  v_row public.contacts;
  v_action uuid;
begin
  select * into v_before from public.contacts where id = p_contact_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (v_before.archived_at is not null) = coalesce(p_archived, true) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  update public.contacts
  set archived_at = case when coalesce(p_archived, true) then now() end, updated_at = now()
  where id = p_contact_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contacts', p_contact_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Soft delete. Links and interactions stay as they are (they hide with it). An open follow-up is
-- dismissed first (dismiss_reminder, its own action), so it leaves the Reminders screen, and one
-- Undo of both actions brings back the contact and the reminder.
create function public.remove_contact(p_contact_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.contacts;
  v_row public.contacts;
  v_ids jsonb := '[]'::jsonb;
  v_step jsonb;
  v_action uuid;
begin
  select * into v_before from public.contacts where id = p_contact_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from public.reminders r where r.id = v_before.reminder_id and r.done_at is null and r.deleted_at is null) then
    v_step := public.dismiss_reminder(v_before.reminder_id, p_tool);
    if v_step->>'status' = 'saved' then
      v_ids := v_ids || (v_step->'action_id');
    end if;
  end if;
  update public.contacts set deleted_at = now(), updated_at = now()
  where id = p_contact_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contacts', p_contact_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  v_ids := v_ids || to_jsonb(v_action);
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', v_ids);
end;
$$;

-- ==== Follow-ups ==============================================================================
-- A new reminder in the user's words with their due date (optional), made by add_reminder as it
-- is, then pointed at by contacts.reminder_id: two actions, one Undo (pointer first, then the
-- reminder). Done in one function rather than two calls (nextActionApi's way) so a failed link
-- can't leave a stray reminder on the Reminders screen. Refused while the contact already has an
-- open follow-up: change it (update_reminder) or complete it first, so no reminder is orphaned.
-- p_date is the caller's logical today, as add_reminder takes it. Archived contacts are allowed.
create function public.set_contact_follow_up(p_contact_id uuid, p_body text, p_due date, p_date date, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.contacts;
  v_row public.contacts;
  v_out jsonb;
  v_action uuid;
begin
  if p_body is null or btrim(p_body) = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Say what the follow-up is.');
  end if;
  if length(p_body) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The follow-up is over 2,000 characters.');
  end if;
  if p_date is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Today''s date is missing.');
  end if;
  select * into v_before from public.contacts where id = p_contact_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from public.reminders r where r.id = v_before.reminder_id and r.done_at is null and r.deleted_at is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'This contact already has a follow-up. Change or complete it first.');
  end if;

  v_out := public.add_reminder(p_body, p_due, p_date, p_tool);
  if v_out->>'status' is distinct from 'saved' then
    raise exception 'set_contact_follow_up: add_reminder returned %', v_out;
  end if;
  update public.contacts set reminder_id = (v_out->'row'->>'id')::uuid, updated_at = now()
  where id = p_contact_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contacts', p_contact_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'reminder', v_out->'row',
                            'action_id', v_action, 'action_ids', jsonb_build_array(v_out->'action_id', v_action));
end;
$$;

-- No planned follow-up: an open one is dismissed (off Reminders, dismiss_reminder's action), then
-- the pointer cleared. A done or dismissed one is left as it is and only the pointer cleared.
-- Nothing linked: saved, no action.
create function public.clear_contact_follow_up(p_contact_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.contacts;
  v_row public.contacts;
  v_ids jsonb := '[]'::jsonb;
  v_step jsonb;
  v_action uuid;
begin
  select * into v_before from public.contacts where id = p_contact_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.reminder_id is null then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  if exists (select 1 from public.reminders r where r.id = v_before.reminder_id and r.done_at is null and r.deleted_at is null) then
    v_step := public.dismiss_reminder(v_before.reminder_id, p_tool);
    if v_step->>'status' = 'saved' then
      v_ids := v_ids || (v_step->'action_id');
    end if;
  end if;
  update public.contacts set reminder_id = null, updated_at = now()
  where id = p_contact_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contacts', p_contact_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  v_ids := v_ids || to_jsonb(v_action);
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', v_ids);
end;
$$;

-- ==== Links to opportunities ==================================================================
-- Links a live contact (archived is fine) to the opportunity of any application or to-apply id.
-- Already linked live (by resolved opportunity): { status: 'already_linked', row } and no action.
-- A removed link for the same pair is brought back rather than a second row made (so an Undo
-- of the old unlink then conflicts instead of making a duplicate).
create function public.link_contact_opportunity(p_contact_id uuid, p_record_id uuid, p_relationship text default null,
                                                p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_opp uuid := public.opportunity_id(p_record_id);
  v_rel text := public.contact_clean(p_relationship);
  v_existing public.contact_opportunities;
  v_row public.contact_opportunities;
  v_action uuid;
begin
  if length(v_rel) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The relationship note is over 200 characters.');
  end if;
  perform 1 from public.contacts where id = p_contact_id and deleted_at is null for update;
  if not found or v_opp is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_existing from public.contact_opportunities l
  where l.contact_id = p_contact_id and l.deleted_at is null
    and (l.opportunity_id = v_opp or public.opportunity_id(l.opportunity_id) = v_opp)
  order by l.created_at, l.id limit 1;
  if found then
    return jsonb_build_object('status', 'already_linked', 'row', to_jsonb(v_existing));
  end if;

  select * into v_existing from public.contact_opportunities l
  where l.contact_id = p_contact_id and l.deleted_at is not null
    and (l.opportunity_id = v_opp or public.opportunity_id(l.opportunity_id) = v_opp)
  order by l.deleted_at desc, l.id limit 1
  for update;
  if found then
    update public.contact_opportunities set deleted_at = null, relationship = v_rel, updated_at = now()
    where id = v_existing.id returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'contact_opportunities', v_row.id, to_jsonb(v_existing), to_jsonb(v_row))
    returning id into v_action;
  else
    insert into public.contact_opportunities (contact_id, opportunity_id, relationship)
    values (p_contact_id, v_opp, v_rel)
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'contact_opportunities', v_row.id, null, to_jsonb(v_row))
    returning id into v_action;
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- The link's short note ("referred me"); blank clears it. Unchanged: no action.
create function public.set_contact_link_relationship(p_link_id uuid, p_relationship text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rel text := public.contact_clean(p_relationship);
  v_before public.contact_opportunities;
  v_row public.contact_opportunities;
  v_action uuid;
begin
  select l.* into v_before from public.contact_opportunities l
  join public.contacts c on c.id = l.contact_id and c.deleted_at is null
  where l.id = p_link_id and l.deleted_at is null
  for update of l;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if length(v_rel) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The relationship note is over 200 characters.');
  end if;
  if v_rel is not distinct from v_before.relationship then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  update public.contact_opportunities set relationship = v_rel, updated_at = now()
  where id = p_link_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contact_opportunities', p_link_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Soft delete of a link. The contact and the opportunity are untouched.
create function public.unlink_contact_opportunity(p_link_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.contact_opportunities;
  v_row public.contact_opportunities;
  v_action uuid;
begin
  select l.* into v_before from public.contact_opportunities l
  join public.contacts c on c.id = l.contact_id and c.deleted_at is null
  where l.id = p_link_id and l.deleted_at is null
  for update of l;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.contact_opportunities set deleted_at = now(), updated_at = now()
  where id = p_link_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contact_opportunities', p_link_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- ==== Interactions ============================================================================
-- Shared checks for add/update: a sentence to show, or null.
create function public.contact_interaction_problem(p_occurred_on date, p_kind text, p_summary text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_occurred_on is null then 'Pick the date.'
    when p_kind is null or p_kind not in ('message_sent', 'message_received', 'call', 'meeting', 'coffee_chat', 'other') then 'Pick what happened.'
    when length(p_summary) > 20000 then 'The summary is over 20,000 characters.'
  end
$$;

-- A dated conversation or outreach on a live contact (archived is fine). p_record_id, optional,
-- is any application or to-apply id; the opportunity it resolves to is stored. The summary is
-- the user's words, verbatim (blank: none). Never made automatically (not by completing a
-- follow-up either).
create function public.add_contact_interaction(p_contact_id uuid, p_occurred_on date, p_kind text, p_summary text default null,
                                               p_record_id uuid default null, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_summary text := case when p_summary ~ '\S' then p_summary end;
  v_problem text := public.contact_interaction_problem(p_occurred_on, p_kind, v_summary);
  v_opp uuid;
  v_row public.contact_interactions;
  v_action uuid;
begin
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  perform 1 from public.contacts where id = p_contact_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_record_id is not null then
    v_opp := public.opportunity_id(p_record_id);
    if v_opp is null then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;
  insert into public.contact_interactions (contact_id, occurred_on, kind, summary, opportunity_id)
  values (p_contact_id, p_occurred_on, p_kind, v_summary, v_opp)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contact_interactions', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Saves every field as given. p_record_id null unlinks the job; one that resolves to the
-- opportunity already stored keeps the stored id. Unchanged: no action.
create function public.update_contact_interaction(p_interaction_id uuid, p_occurred_on date, p_kind text, p_summary text,
                                                  p_record_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_summary text := case when p_summary ~ '\S' then p_summary end;
  v_problem text := public.contact_interaction_problem(p_occurred_on, p_kind, v_summary);
  v_before public.contact_interactions;
  v_row public.contact_interactions;
  v_opp uuid;
  v_action uuid;
begin
  select i.* into v_before from public.contact_interactions i
  join public.contacts c on c.id = i.contact_id and c.deleted_at is null
  where i.id = p_interaction_id and i.deleted_at is null
  for update of i;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if p_record_id is not null then
    v_opp := public.opportunity_id(p_record_id);
    if v_opp is null then
      return jsonb_build_object('status', 'not_found');
    end if;
    if v_before.opportunity_id is not null and public.opportunity_id(v_before.opportunity_id) = v_opp then
      v_opp := v_before.opportunity_id;
    end if;
  end if;
  if (v_before.occurred_on, v_before.kind, v_before.summary, v_before.opportunity_id)
     is not distinct from (p_occurred_on, p_kind, v_summary, v_opp) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  update public.contact_interactions
  set occurred_on = p_occurred_on, kind = p_kind, summary = v_summary, opportunity_id = v_opp, updated_at = now()
  where id = p_interaction_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contact_interactions', p_interaction_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

create function public.remove_contact_interaction(p_interaction_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.contact_interactions;
  v_row public.contact_interactions;
  v_action uuid;
begin
  select i.* into v_before from public.contact_interactions i
  join public.contacts c on c.id = i.contact_id and c.deleted_at is null
  where i.id = p_interaction_id and i.deleted_at is null
  for update of i;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.contact_interactions set deleted_at = now(), updated_at = now()
  where id = p_interaction_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'contact_interactions', p_interaction_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- ==== Reads ===================================================================================
-- An opportunity's live links whose contact isn't removed (archived ones included), oldest
-- first, for any of its application or to-apply ids. Another user's id: empty.
create function public.list_opportunity_contacts(p_record_id uuid)
returns setof public.contact_opportunities
language sql
stable
set search_path = ''
as $$
  select l.* from public.contact_opportunities l
  join public.contacts c on c.id = l.contact_id and c.deleted_at is null
  where l.deleted_at is null
    and public.opportunity_id(p_record_id) is not null
    and (l.opportunity_id = public.opportunity_id(p_record_id) or public.opportunity_id(l.opportunity_id) = public.opportunity_id(p_record_id))
  order by l.created_at, l.id
$$;

-- Stored opportunity ids (from links or interactions) as they resolve now, for reading them
-- against opportunities_v1. An id that no longer resolves for the caller is left out.
create function public.resolve_opportunity_ids(p_ids uuid[])
returns table (stored_id uuid, opportunity_id uuid)
language sql
stable
set search_path = ''
as $$
  select s.id, public.opportunity_id(s.id)
  from (select distinct unnest(p_ids) as id) s
  where public.opportunity_id(s.id) is not null
$$;

-- ==== Undo ====================================================================================
-- Copied from 20261223170000_document_library.sql, plus 9E's tables from
-- 20261224210000_interview_events_prep_log.sql (so the final definition keeps them whichever
-- branch merges first; a name with no table yet is harmless) and contacts, contact_opportunities,
-- contact_interactions.
create or replace function public.undoable_table(p_table text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_table = any (array['weights', 'breaks', 'food_log', 'saved_meals', 'leetcode_log', 'callbacks', 'notes',
                              'applications', 'foods', 'workouts', 'sets', 'exercises', 'application_reminders', 'runs',
                              'reminders', 'finance_transactions', 'checking_balances', 'vanguard_holdings', 'subscriptions',
                              'seasons', 'season_notes', 'phases', 'spending', 'life_experiences', 'eod_answers',
                              'callback_updates', 'chess_notes', 'saved_spends', 'application_resumes', 'resume_templates',
                              'resume_entries', 'resume_bullets', 'resume_skill_lines', 'job_attachments', 'spend_categories',
                              'application_statuses', 'experience_categories', 'journals', 'season_journals',
                              'application_status_stages', 'opportunity_details', 'documents', 'document_versions',
                              'opportunity_documents', 'interview_events', 'interview_event_changes', 'prep_activity_types',
                              'prep_entries', 'contacts', 'contact_opportunities', 'contact_interactions'])
$$;

-- ==== Execute rights ==========================================================================
revoke execute on function
  public.contact_guard(),
  public.contact_child_guard(),
  public.contact_fields_problem(text, text, text, text, text, text, text, text),
  public.contact_clean(text),
  public.contact_interaction_problem(date, text, text),
  public.add_contact(text, text, text, text, text, text, text, text, text),
  public.update_contact(uuid, text, text, text, text, text, text, text, text, text),
  public.archive_contact(uuid, boolean, text),
  public.remove_contact(uuid, text),
  public.set_contact_follow_up(uuid, text, date, date, text),
  public.clear_contact_follow_up(uuid, text),
  public.link_contact_opportunity(uuid, uuid, text, text),
  public.set_contact_link_relationship(uuid, text, text),
  public.unlink_contact_opportunity(uuid, text),
  public.add_contact_interaction(uuid, date, text, text, uuid, text),
  public.update_contact_interaction(uuid, date, text, text, uuid, text),
  public.remove_contact_interaction(uuid, text),
  public.list_opportunity_contacts(uuid),
  public.resolve_opportunity_ids(uuid[])
from public, anon;

-- The helpers run inside the writes as the caller, so the caller needs them too; they read
-- nothing.
grant execute on function
  public.contact_fields_problem(text, text, text, text, text, text, text, text),
  public.contact_clean(text),
  public.contact_interaction_problem(date, text, text),
  public.add_contact(text, text, text, text, text, text, text, text, text),
  public.update_contact(uuid, text, text, text, text, text, text, text, text, text),
  public.archive_contact(uuid, boolean, text),
  public.remove_contact(uuid, text),
  public.set_contact_follow_up(uuid, text, date, date, text),
  public.clear_contact_follow_up(uuid, text),
  public.link_contact_opportunity(uuid, uuid, text, text),
  public.set_contact_link_relationship(uuid, text, text),
  public.unlink_contact_opportunity(uuid, text),
  public.add_contact_interaction(uuid, date, text, text, uuid, text),
  public.update_contact_interaction(uuid, date, text, text, uuid, text),
  public.remove_contact_interaction(uuid, text),
  public.list_opportunity_contacts(uuid),
  public.resolve_opportunity_ids(uuid[])
to authenticated;
