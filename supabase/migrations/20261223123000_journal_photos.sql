insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('journal-photos', 'journal-photos', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']);

create function public.can_access_journal_photo(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select split_part(p_name, '/', 1) = (select auth.uid())::text
    and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$'
    and exists (
      select 1 from public.notes
      where id::text = split_part(p_name, '/', 2) and user_id = (select auth.uid())
        and deleted_at is null
        and (kind in ('personal', 'custom') or (kind in ('journal', 'content') and public.is_owner()))
        and (kind <> 'custom' or exists (
          select 1 from public.journals
          where id = notes.journal_id and user_id = (select auth.uid()) and deleted_at is null
        ))
    )
$$;

revoke execute on function public.can_access_journal_photo(text) from public, anon;
grant execute on function public.can_access_journal_photo(text) to authenticated;

create policy journal_photos_read on storage.objects for select to authenticated
using (bucket_id = 'journal-photos' and public.can_access_journal_photo(name));

create policy journal_photos_upload on storage.objects for insert to authenticated
with check (bucket_id = 'journal-photos' and public.can_access_journal_photo(name));

create policy journal_photos_delete on storage.objects for delete to authenticated
using (bucket_id = 'journal-photos' and public.can_access_journal_photo(name));
