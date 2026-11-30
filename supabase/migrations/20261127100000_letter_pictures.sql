-- Future Letters: pictures inside a letter, sealed like its text.
--
-- A picture lives in the private letter-pictures bucket at <letter id>/<file>.jpg, and the
-- letter's body says where it goes with a [[picture:<letter id>/<file>.jpg]] line. The
-- database decides who reads it, not the screens: the owner can read (download, sign a
-- URL for, or list) a picture only once a letter with that id exists and is open. Until
-- then the owner can only add pictures to it, and count them through the body's markers.
--
-- The app picks a new letter's id itself (crypto.randomUUID()) so it can upload the
-- pictures under that id before the letter row exists, then seal the letter with it.
--
-- Deleting: the Storage API's remove needs SELECT on the object as well as DELETE, and
-- Postgres applies the SELECT policy to a DELETE's WHERE too, so the owner can't delete a
-- sealed letter's pictures directly. The server does it (/api/letters/remove, service
-- role) after the letter row is gone, for a sealed or an opened letter alike, and picks
-- up any left behind (future_letter_ids below). Pictures waiting to be removed are never
-- readable meanwhile: their letter is gone and its id can't be used again. The DELETE
-- policy below still only ever allows pictures of letters that aren't open.

-- The id comes from the app now. Every other grant stays as it was (20261107110000).
grant insert (id) on public.future_letters to authenticated;

-- Every letter id ever used, kept after the letter is deleted. A picture is readable once
-- "a letter with this id is open", so an id must never come back: otherwise deleting a
-- sealed letter (its pictures still there) and sealing a new one under the same id for
-- tomorrow would open the old pictures early. Deleting also records that the folder's
-- pictures are still to be removed, however the letter was deleted (the app's route or a
-- plain DELETE through the API); the server removes them (lib/letterPictures.ts).
-- The owner has no access to this table at all.
create table public.future_letter_ids (
  id uuid primary key,
  deleted_at timestamptz,
  pictures_removed_at timestamptz
);
alter table public.future_letter_ids enable row level security;
revoke all on public.future_letter_ids from anon, authenticated;
-- The server's sweep and the failed-seal discard (lib/letterPictures.ts, /api/letters/remove).
grant select, update (pictures_removed_at) on public.future_letter_ids to service_role;
create index future_letter_ids_cleanup_idx on public.future_letter_ids (deleted_at)
  where deleted_at is not null and pictures_removed_at is null;

create function public.future_letter_ids_track()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.future_letter_ids (id) values (new.id) on conflict do nothing;
    if not found then
      raise exception 'This letter id has been used before' using errcode = '23505';
    end if;
    return new;
  end if;
  update public.future_letter_ids set deleted_at = now() where id = old.id;
  return old;
end;
$$;

revoke execute on function public.future_letter_ids_track() from public, anon, authenticated;

create trigger future_letter_ids_insert
after insert on public.future_letters
for each row execute function public.future_letter_ids_track();

create trigger future_letter_ids_delete
after delete on public.future_letters
for each row execute function public.future_letter_ids_track();

-- The letters already there. Writes wait until this migration commits, so none slips in
-- between this snapshot and the triggers above.
-- Inside a do block: `supabase db push` runs a migration as one implicit transaction,
-- and Postgres refuses a top-level LOCK TABLE there (25P01). In plpgsql it isn't top
-- level, and the lock is still held until the migration commits.
do $$
begin
  lock table public.future_letters in share row exclusive mode;
  insert into public.future_letter_ids (id) select id from public.future_letters on conflict do nothing;
end
$$;

-- The 15-minute tick also runs when a deleted letter's pictures are still to be removed,
-- so they don't wait for the next letter to come due. Otherwise as in 20261107110000.
create or replace function public.future_letters_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  -- Nothing to do: no request.
  if not exists (
    select 1 from public.future_letters
    where (opened_at is null and deliver_at <= now()) or (opened_at is not null and emailed_at is null)
  ) and not exists (
    select 1 from public.future_letter_ids where deleted_at is not null and pictures_removed_at is null
  ) then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := replace(v_url, '/api/watch/refresh', '/api/letters/deliver'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.future_letters_tick() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('letter-pictures', 'letter-pictures', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The letter a picture belongs to: its path's first folder as a uuid, or null when that
-- isn't a uuid. plpgsql, so the cast is only ever tried after the check (a SQL function
-- could be inlined and its cast folded at plan time, raising on a bad path).
create function public.letter_picture_letter(p_name text)
returns uuid
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  v_folder text := (storage.foldername(p_name))[1];
begin
  if v_folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_folder::uuid;
  end if;
  return null;
end;
$$;

revoke execute on function public.letter_picture_letter(text) from public, anon;
grant execute on function public.letter_picture_letter(text) to authenticated;

-- Adding: only <uuid>/<name>.jpg, and never to a letter that's already open (a new
-- letter's id isn't in the table yet; a sealed one's is, and that's fine).
create policy letter_pictures_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'letter-pictures'
  and (select public.is_owner())
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,64}\.jpg$'
  and not exists (
    select 1 from public.future_letters l
    where l.id = public.letter_picture_letter(name) and l.opened_at is not null
  )
);

-- Reading: only an open letter's pictures. A path whose folder isn't a uuid matches no
-- letter, so it's never readable (and never raises).
create policy letter_pictures_select on storage.objects for select to authenticated
using (
  bucket_id = 'letter-pictures'
  and (select public.is_owner())
  and exists (
    select 1 from public.future_letters l
    where l.id = public.letter_picture_letter(name) and l.opened_at is not null
  )
);

-- Deleting: never an open letter's pictures from the app (the server deletes those with
-- the letter). See the note at the top: in practice the server does every delete.
create policy letter_pictures_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'letter-pictures'
  and (select public.is_owner())
  and public.letter_picture_letter(name) is not null
  and not exists (
    select 1 from public.future_letters l
    where l.id = public.letter_picture_letter(name) and l.opened_at is not null
  )
);

-- No UPDATE policy: a picture can't be replaced, moved or upserted.

-- How many pictures each sealed letter holds, counted from its body's markers without
-- returning the body. Only markers for the letter's own folder count, as only those are
-- shown when it opens (lib/letters.ts letterParts).
create function public.letter_picture_counts()
returns table (id uuid, n int)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_owner()) then
    raise exception 'not allowed';
  end if;
  -- Letters with no pictures aren't listed (none with a stray "[[picture:" either).
  return query
    select c.id, c.n
    from (
      select l.id, regexp_count(l.body, '\[\[picture:' || l.id::text || '/[A-Za-z0-9_-]{1,64}\.jpg\]\]')::int as n
      from public.future_letters l
      where l.opened_at is null
    ) c
    where c.n > 0;
end;
$$;

revoke execute on function public.letter_picture_counts() from public, anon;
grant execute on function public.letter_picture_counts() to authenticated;
