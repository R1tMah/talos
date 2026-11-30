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
-- role) after the letter row is gone, for a sealed or an opened letter alike. The DELETE
-- policy below still only ever allows pictures of letters that aren't open.

-- The id comes from the app now. Every other grant stays as it was (20261107110000).
grant insert (id) on public.future_letters to authenticated;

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
  return query
    select l.id, regexp_count(l.body, '\[\[picture:' || l.id::text || '/[A-Za-z0-9_-]{1,64}\.jpg\]\]')::int
    from public.future_letters l
    where l.opened_at is null and strpos(l.body, '[[picture:') > 0;
end;
$$;

revoke execute on function public.letter_picture_counts() from public, anon;
grant execute on function public.letter_picture_counts() to authenticated;
