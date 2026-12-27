-- Private journals: once an account's journal and Season text is encrypted, erase the readable
-- copies the server still keeps of it. The owner accepted that Undo can't go back past this point.
--
-- Readable copies left after turning it on:
--   * actions: before/after snapshots of every journal and Season write, including the re-saves
--     that encrypted the text (their `before` is the plain text), and source_text (the
--     connector's copy of the message that asked for the write);
--   * soft-deleted journal entries, Seasons and Season updates (the write functions skip deleted
--     rows, so the device never re-saved them);
--   * the Chat log: message_log rows for journal messages and end-of-day journal answers, their
--     follow-up cards, and their proposals.
--
-- seal_deleted_private_text lets the device encrypt a soft-deleted row in place. Blanking isn't
-- possible everywhere (season_notes.body must not be empty), and encrypting keeps the words for
-- the device. These writes aren't logged: Undo has nothing to restore in a deleted row.
--
-- forget_private_journal_history runs once per account (history_forgotten_at), only after
-- encrypted_at is set and no readable journal or Season text is left in any row. It changes only
-- the caller's rows. An erased action keeps its non-text fields (kind, dates, ids) and gains
-- "private_erased": true in both snapshots, so undo_action's own check (the row must equal the
-- `after` snapshot) always refuses it as a conflict, which the app reports as erased: it can never
-- restore an empty entry. undo_action itself is unchanged.
--
-- Content ideas, Talos ideas, mock summaries and weight notes are never touched: only the four
-- journal kinds of notes, seasons.plan and season_notes.body.

alter table public.private_journal_keys add column history_forgotten_at timestamptz;

-- Text a journal or Season column holds that the server can read: not empty, not an envelope.
create function public.private_text_readable(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and p <> '' and p not like 'talos-private:v1:%'
$$;

-- A snapshot with its readable private fields nulled and the erased marker added.
create function public.private_snapshot_erased(p jsonb, p_fields text[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when p is null then null else
    p || coalesce((
      select jsonb_object_agg(f, null)
      from unnest(p_fields) f
      where jsonb_typeof(p -> f) = 'string' and public.private_text_readable(p ->> f)
    ), '{}'::jsonb) || '{"private_erased": true}'::jsonb
  end
$$;

-- Whether an actions row is a journal or Season write with readable text in a snapshot.
create function public.private_action_readable(p_table text, p_before jsonb, p_after jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_table
    when 'notes' then
      (coalesce(p_before ->> 'kind', '') in ('personal', 'journal', 'custom', 'uncategorized')
        or coalesce(p_after ->> 'kind', '') in ('personal', 'journal', 'custom', 'uncategorized'))
      and (public.private_text_readable(p_before ->> 'body') or public.private_text_readable(p_before ->> 'title')
        or public.private_text_readable(p_after ->> 'body') or public.private_text_readable(p_after ->> 'title'))
    when 'seasons' then public.private_text_readable(p_before ->> 'plan') or public.private_text_readable(p_after ->> 'plan')
    when 'season_notes' then public.private_text_readable(p_before ->> 'body') or public.private_text_readable(p_after ->> 'body')
    else false
  end
$$;

revoke execute on function public.private_text_readable(text), public.private_snapshot_erased(jsonb, text[]),
  public.private_action_readable(text, jsonb, jsonb) from public, anon;
grant execute on function public.private_text_readable(text), public.private_snapshot_erased(jsonb, text[]),
  public.private_action_readable(text, jsonb, jsonb) to authenticated;

-- Encrypted text into one of the caller's soft-deleted journal entries (p_text: body, p_title:
-- title), Seasons (p_text: plan) or Season updates (p_text: body). A null leaves that column as it
-- is; anything given must be an envelope. Security definer only to reach deleted rows without a
-- logged write function; it filters by the caller itself.
create function public.seal_deleted_private_text(p_table text, p_id uuid, p_text text, p_title text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n integer;
begin
  if v_uid is null then
    raise exception 'seal_deleted_private_text needs a user' using errcode = '28000';
  end if;
  if not exists (select 1 from public.private_journal_keys where user_id = v_uid and deleted_at is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (p_text is null and p_title is null)
     or (p_text is not null and p_text not like 'talos-private:v1:%')
     or (p_title is not null and (p_table <> 'notes' or p_title not like 'talos-private:v1:%')) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_table = 'notes' then
    update public.notes set body = coalesce(p_text, body), title = coalesce(p_title, title)
    where id = p_id and user_id = v_uid and deleted_at is not null and kind in ('personal', 'journal', 'custom', 'uncategorized');
  elsif p_table = 'seasons' then
    update public.seasons set plan = p_text where id = p_id and user_id = v_uid and deleted_at is not null;
  elsif p_table = 'season_notes' then
    update public.season_notes set body = p_text where id = p_id and user_id = v_uid and deleted_at is not null;
  else
    return jsonb_build_object('status', 'invalid');
  end if;
  get diagnostics v_n = row_count;
  return jsonb_build_object('status', case when v_n = 1 then 'saved' else 'not_found' end);
end;
$$;
revoke execute on function public.seal_deleted_private_text(text, uuid, text, text) from public, anon;
grant execute on function public.seal_deleted_private_text(text, uuid, text, text) to authenticated;

-- Erases the caller's readable journal and Season history, once. Statuses: saved (with counts),
-- already_done, not_found (the mode is off), not_encrypted (encrypted_at not set yet), and
-- readable_left (with a count: rows that still hold readable text; the device encrypts them and
-- calls again). Security definer because actions and the Chat log have no update path for a
-- session; every statement filters by the caller.
create function public.forget_private_journal_history()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key public.private_journal_keys;
  v_left integer;
  v_msgs uuid[];
  v_actions integer;
  v_sources integer;
begin
  if v_uid is null then
    raise exception 'forget_private_journal_history needs a user' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext('private_journal_keys:' || v_uid::text));
  select * into v_key from public.private_journal_keys where user_id = v_uid and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_key.history_forgotten_at is not null then
    return jsonb_build_object('status', 'already_done');
  end if;
  if v_key.encrypted_at is null then
    return jsonb_build_object('status', 'not_encrypted');
  end if;

  select count(*) into v_left from (
    select 1 from public.notes
    where user_id = v_uid and kind in ('personal', 'journal', 'custom', 'uncategorized')
      and (public.private_text_readable(body) or public.private_text_readable(title))
    union all
    select 1 from public.seasons where user_id = v_uid and public.private_text_readable(plan)
    union all
    select 1 from public.season_notes where user_id = v_uid and public.private_text_readable(body)
  ) x;
  if v_left > 0 then
    return jsonb_build_object('status', 'readable_left', 'count', v_left);
  end if;

  -- Chat log rows that held journal text, told apart by what they did, never by their words:
  --   * sent with the Personal Journal or Work Journal chip;
  --   * read as a journal note (add_note of any kind but a content or Talos idea: the model's
  --     kind is a custom journal's name for one), by the prefix rule or the model;
  --   * a proposal for a journal note, or an end-of-day card proposing a journal entry;
  --   * an end-of-day interview whose logged answers include a journal question's;
  --   * a card (in the reply or a follow-up) for a saved journal entry.
  -- Read before the actions are erased; the kind they test survives erasing anyway.
  select coalesce(array_agg(m.id), '{}') into v_msgs
  from public.message_log m
  where m.user_id = v_uid and (
    m.tab in ('personal', 'journal')
    or (jsonb_typeof(m.tool_calls) = 'array' and exists (
      select 1 from jsonb_array_elements(m.tool_calls) c
      where c ->> 'name' = 'add_note' and c -> 'input' ->> 'kind' is not null
        and c -> 'input' ->> 'kind' not in ('content', 'talos')))
    or (m.route = 'eod' and m.text ~ '(^|\n)(Work journal|Personal journal): ')
    or exists (
      select 1 from public.pending_proposals p
      where p.user_id = v_uid and p.message_id = m.id and (
        (p.tool = 'add_note' and p.args ->> 'kind' in ('personal', 'journal', 'custom', 'uncategorized'))
        or (p.tool = 'save_eod' and jsonb_typeof(p.args -> 'notes') = 'array' and exists (
          select 1 from jsonb_array_elements(p.args -> 'notes') n where n ->> 'kind' in ('personal', 'journal')))))
    or exists (
      select 1
      from (
        select c from jsonb_array_elements(case when jsonb_typeof(m.response -> 'cards') = 'array' then m.response -> 'cards' else '[]'::jsonb end) c
        union all
        select c from public.message_followups f,
          jsonb_array_elements(case when jsonb_typeof(f.cards) = 'array' then f.cards else '[]'::jsonb end) c
        where f.user_id = v_uid and f.message_id = m.id
      ) cards
      join public.actions a on a.id::text = cards.c ->> 'actionId'
      where a.user_id = v_uid and a.table_name = 'notes'
        and coalesce(a.after ->> 'kind', a.before ->> 'kind') in ('personal', 'journal', 'custom', 'uncategorized'))
  );

  update public.message_log
  set text = '', tool_calls = null, response = '{"cards": [], "private_erased": true}'::jsonb
  where user_id = v_uid and id = any(v_msgs);
  update public.message_followups set cards = '[]'::jsonb
  where user_id = v_uid and message_id = any(v_msgs);
  update public.pending_proposals
  set args = '{}'::jsonb, used_at = coalesce(used_at, now())
  where user_id = v_uid and (
    message_id = any(v_msgs)
    or (tool = 'add_note' and args ->> 'kind' in ('personal', 'journal', 'custom', 'uncategorized'))
    or (tool = 'save_eod' and jsonb_typeof(args -> 'notes') = 'array' and exists (
      select 1 from jsonb_array_elements(args -> 'notes') n where n ->> 'kind' in ('personal', 'journal'))));

  update public.actions
  set before = public.private_snapshot_erased(before, case table_name when 'notes' then array['body', 'title'] when 'seasons' then array['plan'] else array['body'] end),
      after = public.private_snapshot_erased(after, case table_name when 'notes' then array['body', 'title'] when 'seasons' then array['plan'] else array['body'] end)
  where user_id = v_uid and table_name in ('notes', 'seasons', 'season_notes')
    and public.private_action_readable(table_name, before, after);
  get diagnostics v_actions = row_count;

  update public.actions set source_text = null
  where user_id = v_uid and public.private_text_readable(source_text) and (
    table_name in ('seasons', 'season_notes')
    or (table_name = 'notes' and coalesce(after ->> 'kind', before ->> 'kind') in ('personal', 'journal', 'custom', 'uncategorized')));
  get diagnostics v_sources = row_count;

  update public.private_journal_keys set history_forgotten_at = now() where id = v_key.id;
  return jsonb_build_object('status', 'saved', 'actions', v_actions, 'sources', v_sources, 'messages', coalesce(array_length(v_msgs, 1), 0));
end;
$$;
revoke execute on function public.forget_private_journal_history() from public, anon;
grant execute on function public.forget_private_journal_history() to authenticated;
