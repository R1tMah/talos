-- 9G-04: Inbox updates become an explicit opt-in, and a proposal can be edited before it's applied.
--
-- Opt-in. inbox_scan.enabled defaults to true at sign-up, and connecting Google (for Calendar)
-- grants gmail.readonly in the same consent, so until now anyone who connected Google had their
-- inbox scanned without turning anything on. opted_in_at records the tap on "Scan my inbox" in
-- Settings > Inbox; the app scans only when it is set (and enabled is true). Turning the switch on
-- also restarts the window, so no mail from before that tap is read; turning it off clears it.
-- Nothing is backfilled: everyone, the owner included, turns it on once.
--
-- Edit. "Edit" on the banner corrects what Claude read (organization, role, what happened) on the
-- pending row, then applies it with apply_inbox_update, unchanged. Only those columns are opened
-- to the user's own rows (RLS already scopes pending_inbox_updates to user_id); kind and
-- proposed_status keep their check constraints.
--
-- Risk categories (CLAUDE.md): none of 1-7. A new nullable column only new code reads, a new
-- security-invoker function, and column grants. Prod's current code ignores both.

alter table public.inbox_scan add column opted_in_at timestamptz;

grant update (company, role, kind, proposed_status) on public.pending_inbox_updates to authenticated;

-- Security invoker: RLS limits it to the caller's own row.
create function public.set_inbox_scan(p_enabled boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  r public.inbox_scan;
begin
  if p_enabled is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.inbox_scan s set
    enabled = p_enabled,
    opted_in_at = case when p_enabled then now() else null end,
    started_at = case when p_enabled then now() else s.started_at end,
    updated_at = now()
  where s.user_id = (select auth.uid())
  returning * into r;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  return jsonb_build_object('status', 'saved', 'enabled', r.enabled, 'opted_in_at', r.opted_in_at, 'started_at', r.started_at);
end;
$$;

grant update (opted_in_at, started_at) on public.inbox_scan to authenticated;
revoke execute on function public.set_inbox_scan(boolean) from public, anon;
grant execute on function public.set_inbox_scan(boolean) to authenticated;
