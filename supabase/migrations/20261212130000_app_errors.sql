-- Error monitoring: every server error, cron failure and client crash, with the user it hit,
-- so the owner hears about a friend's broken screen before the friend gives up on TALOS.
--
-- The exception to "every row belongs to a user": a row is written by the server with the
-- service key (lib/errors/logError.ts), often with no user at all (signed out, a cron run
-- before it knows whose turn it is). user_id is who it happened to, not who owns the row.
-- The owner reads all of it (Settings > Errors); nobody else reads or writes any of it.
--
-- It's a log, not anyone's entries: no deleted_at, no Undo, and rows older than 30 days are
-- deleted outright by the insert function, which keeps the table bounded without a cron.

create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  -- set null, not cascade: an account deleted later keeps its errors, unattributed.
  user_id uuid references auth.users(id) on delete set null,
  source text not null check (source in ('server', 'client', 'cron')),
  route text check (length(route) <= 300),
  message text not null check (length(message) <= 1000),
  stack text check (length(stack) <= 4000),
  digest text check (length(digest) <= 100),
  user_agent text check (length(user_agent) <= 300),
  -- The message with ids and numbers taken out (lib/errors/errorFingerprint.ts): one group
  -- in Settings > Errors, and what "a new kind of error" means for the owner's alert.
  fingerprint text not null check (length(fingerprint) <= 300),
  -- Set on the row whose arrival pushed a notification to the owner, for the once-an-hour limit.
  alerted_at timestamptz
);
create index app_errors_at on public.app_errors (at desc);
create index app_errors_fingerprint on public.app_errors (fingerprint, at desc);
create index app_errors_alerted on public.app_errors (alerted_at desc) where alerted_at is not null;

alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated, service_role;
grant select on public.app_errors to authenticated;
create policy owner_read on public.app_errors for select to authenticated using ((select public.is_owner()));
grant select, insert, update, delete on public.app_errors to service_role;

-- Logs one error. Returns { logged, alert }: alert is true when this is the first of its kind
-- in 30 days and no alert went out in the last hour, and the caller then pushes one to the
-- owner. A burst is cut off rather than stored: past 50 of one kind, or 1000 in all, in an
-- hour, the rest of that hour is dropped (logged: false), so a crash loop can't fill the table.
-- An unknown user id (an account since deleted) is stored as null instead of failing the insert;
-- the service role can't read auth.users, so the foreign key is what finds out.
create function public.log_app_error(
  p_source text, p_message text, p_fingerprint text,
  p_user_id uuid default null, p_route text default null, p_stack text default null,
  p_digest text default null, p_user_agent text default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_fingerprint text := left(coalesce(nullif(btrim(p_fingerprint), ''), '(empty)'), 300);
  v_new boolean;
  v_alert boolean := false;
  v_id uuid;
begin
  if (select count(*) from public.app_errors where fingerprint = v_fingerprint and at > now() - interval '1 hour') >= 50
     or (select count(*) from public.app_errors where at > now() - interval '1 hour') >= 1000 then
    return jsonb_build_object('logged', false, 'alert', false);
  end if;

  -- Two first-of-their-kind errors arriving together must not both alert.
  perform pg_advisory_xact_lock(hashtext('public.app_errors alert'));

  v_new := not exists (select 1 from public.app_errors where fingerprint = v_fingerprint and at > now() - interval '30 days');
  if v_new then
    v_alert := not exists (select 1 from public.app_errors where alerted_at > now() - interval '1 hour');
  end if;

  begin
    insert into public.app_errors (user_id, source, route, message, stack, digest, user_agent, fingerprint, alerted_at)
    values (p_user_id, p_source, left(p_route, 300), left(coalesce(nullif(btrim(p_message), ''), '(no message)'), 1000),
      left(p_stack, 4000), left(p_digest, 100), left(p_user_agent, 300), v_fingerprint, case when v_alert then now() end)
    returning id into v_id;
  exception when foreign_key_violation then
    insert into public.app_errors (user_id, source, route, message, stack, digest, user_agent, fingerprint, alerted_at)
    values (null, p_source, left(p_route, 300), left(coalesce(nullif(btrim(p_message), ''), '(no message)'), 1000),
      left(p_stack, 4000), left(p_digest, 100), left(p_user_agent, 300), v_fingerprint, case when v_alert then now() end)
    returning id into v_id;
  end;

  delete from public.app_errors where at < now() - interval '30 days';

  return jsonb_build_object('logged', true, 'alert', v_alert, 'id', v_id);
end;
$$;

revoke execute on function public.log_app_error(text, text, text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.log_app_error(text, text, text, uuid, text, text, text, text) to service_role;
