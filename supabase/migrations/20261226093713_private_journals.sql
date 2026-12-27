-- Private journals: journal entries and Season text encrypted on the user's device, so the
-- database holds only text it can't read. Optional, per account.
--
--   private_journal_keys      one live row per user who turned it on. public_key is a P-256 ECDH
--                             public key (raw point, base64) that server writers (the connector,
--                             Chat, end of day) seal new entries to. Everything else here is
--                             ciphertext: the private key and a copy of the recovery key, each
--                             under the user's data key, and the data key under the recovery key.
--                             encrypted_at is set once the device finished re-saving the text
--                             written before it was turned on.
--   private_journal_passkeys  one row per passkey: its WebAuthn credential id, the PRF salt the
--                             device asks it for, and the data key wrapped under that PRF output.
--
-- Nothing here lets the server decrypt: the data key exists in the clear only on a device.
-- Encrypted text goes in the existing columns (notes.body and title, seasons.plan,
-- season_notes.body) as "talos-private:v1:<sym|sealed>:<base64>", so the write functions, Undo
-- and soft delete are unchanged.
--
-- The key rows aren't in the actions log: Undo would only ever un-make keys the text already
-- depends on, and turning the mode off isn't offered yet.
--
-- private_text_guard: for an account with the mode on, a journal entry, Season plan or update
-- can only be written encrypted (or empty). Every path that misses encryption (an older
-- deployment, a forgotten writer, Undo of a write made before the mode was on) fails instead of
-- storing readable text. It changes nothing for accounts with the mode off, which is every
-- account when this ships. A row whose text isn't changing (a soft delete, a date or done
-- change, a plain row not yet re-saved) passes.

-- ==== Tables ================================================================================
create table public.private_journal_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  public_key text not null check (public_key ~ '^[A-Za-z0-9+/=_-]+$' and length(public_key) <= 200),
  wrapped_private_key text not null check (wrapped_private_key ~ '^[A-Za-z0-9+/=_-]+$' and length(wrapped_private_key) <= 1000),
  recovery_wrapped_data_key text not null check (recovery_wrapped_data_key ~ '^[A-Za-z0-9+/=_-]+$' and length(recovery_wrapped_data_key) <= 200),
  wrapped_recovery_key text not null check (wrapped_recovery_key ~ '^[A-Za-z0-9+/=_-]+$' and length(wrapped_recovery_key) <= 200),
  encrypted_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index private_journal_keys_live on public.private_journal_keys (user_id) where deleted_at is null;

create table public.private_journal_passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  credential_id text not null check (credential_id ~ '^[A-Za-z0-9_-]+$' and length(credential_id) <= 1400),
  prf_salt text not null check (prf_salt ~ '^[A-Za-z0-9+/=_-]+$' and length(prf_salt) <= 100),
  wrapped_data_key text not null check (wrapped_data_key ~ '^[A-Za-z0-9+/=_-]+$' and length(wrapped_data_key) <= 200),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index private_journal_passkeys_live on public.private_journal_passkeys (user_id, credential_id) where deleted_at is null;

alter table public.private_journal_keys enable row level security;
alter table public.private_journal_passkeys enable row level security;
revoke all on public.private_journal_keys, public.private_journal_passkeys from anon, authenticated;
grant select, insert on public.private_journal_keys, public.private_journal_passkeys to authenticated;
grant update (encrypted_at) on public.private_journal_keys to authenticated;
create policy owner_all on public.private_journal_keys for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.private_journal_passkeys for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ==== Functions =============================================================================
-- Both rows in one write, so an account is never left with keys and no passkey to open them.
create function public.turn_on_private_journals(
  p_public_key text, p_wrapped_private_key text, p_recovery_wrapped_data_key text, p_wrapped_recovery_key text,
  p_credential_id text, p_prf_salt text, p_wrapped_data_key text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('private_journal_keys:' || (select auth.uid())::text));
  if exists (select 1 from public.private_journal_keys where user_id = (select auth.uid()) and deleted_at is null) then
    return jsonb_build_object('status', 'already_on');
  end if;
  insert into public.private_journal_keys (public_key, wrapped_private_key, recovery_wrapped_data_key, wrapped_recovery_key)
  values (p_public_key, p_wrapped_private_key, p_recovery_wrapped_data_key, p_wrapped_recovery_key);
  insert into public.private_journal_passkeys (credential_id, prf_salt, wrapped_data_key)
  values (p_credential_id, p_prf_salt, p_wrapped_data_key);
  return jsonb_build_object('status', 'saved');
end;
$$;
revoke execute on function public.turn_on_private_journals(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.turn_on_private_journals(text, text, text, text, text, text, text) to authenticated;

create function public.add_private_journal_passkey(p_credential_id text, p_prf_salt text, p_wrapped_data_key text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.private_journal_keys where user_id = (select auth.uid()) and deleted_at is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  insert into public.private_journal_passkeys (credential_id, prf_salt, wrapped_data_key)
  values (p_credential_id, p_prf_salt, p_wrapped_data_key)
  on conflict (user_id, credential_id) where deleted_at is null do nothing;
  if not found then
    return jsonb_build_object('status', 'already_added');
  end if;
  return jsonb_build_object('status', 'saved');
end;
$$;
revoke execute on function public.add_private_journal_passkey(text, text, text) from public, anon;
grant execute on function public.add_private_journal_passkey(text, text, text) to authenticated;

create function public.finish_private_journal_encryption()
returns jsonb
language sql
set search_path = ''
as $$
  with u as (
    update public.private_journal_keys set encrypted_at = coalesce(encrypted_at, now())
    where user_id = (select auth.uid()) and deleted_at is null
    returning 1
  )
  select jsonb_build_object('status', case when exists (select 1 from u) then 'saved' else 'not_found' end)
$$;
revoke execute on function public.finish_private_journal_encryption() from public, anon;
grant execute on function public.finish_private_journal_encryption() to authenticated;

-- What server writers seal to: the caller's public key, or null with the mode off. With no user
-- (a bare service-role client) it raises, so a writer that can't tell whose text it holds fails
-- rather than storing it readable.
create function public.private_journal_public_key()
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'private_journal_public_key needs a user' using errcode = '28000';
  end if;
  return (select public_key from public.private_journal_keys where user_id = (select auth.uid()) and deleted_at is null);
end;
$$;
revoke execute on function public.private_journal_public_key() from public, anon;
grant execute on function public.private_journal_public_key() to authenticated, service_role;

-- ==== Guard =================================================================================
create function public.private_text_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_new text[];
  v_old text[];
begin
  if tg_table_name = 'notes' then
    if new.kind not in ('personal', 'journal', 'custom', 'uncategorized') then
      return new;
    end if;
    v_new := array[new.body, new.title];
    if tg_op = 'UPDATE' and old.kind = new.kind then v_old := array[old.body, old.title]; end if;
  elsif tg_table_name = 'seasons' then
    v_new := array[new.plan];
    if tg_op = 'UPDATE' then v_old := array[old.plan]; end if;
  else
    v_new := array[new.body];
    if tg_op = 'UPDATE' then v_old := array[old.body]; end if;
  end if;
  if v_old is not distinct from v_new then
    return new;
  end if;
  if not exists (select 1 from public.private_journal_keys where user_id = new.user_id and deleted_at is null) then
    return new;
  end if;
  if exists (select 1 from unnest(v_new) t where t is not null and t <> '' and t not like 'talos-private:v1:%') then
    raise exception 'private journals: % text must be encrypted', tg_table_name using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger private_text_guard before insert or update of body, title, kind on public.notes
  for each row execute function public.private_text_guard();
create trigger private_text_guard before insert or update of plan on public.seasons
  for each row execute function public.private_text_guard();
create trigger private_text_guard before insert or update of body on public.season_notes
  for each row execute function public.private_text_guard();
