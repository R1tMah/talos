-- Feedback from beta users (Settings > Send feedback). Each person writes and reads their own;
-- the owner reads everyone's and marks them read (Settings > Feedback). /api/feedback inserts
-- through the sender's session, so RLS checks the row is theirs, then pushes the owner.
-- Not an entry of anyone's tracking, so Undo doesn't touch it and nothing logs an action.

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  message text not null check (btrim(message) <> '' and length(message) <= 4000),
  path text check (path ~ '^/' and length(path) <= 300),  -- the page it was about, when the sender kept it
  app_version text check (length(app_version) <= 100),     -- the deployed commit, when known
  user_agent text check (length(user_agent) <= 300),
  sender text,  -- name or email at the time, set by feedback_sender() so the owner sees who wrote
  created_at timestamptz not null default now(),
  read_at timestamptz,
  deleted_at timestamptz
);
create index feedback_user_id on public.feedback (user_id);
-- Settings > Feedback lists everyone's newest first.
create index feedback_created on public.feedback (created_at desc) where deleted_at is null;

alter table public.feedback enable row level security;
grant select on public.feedback to authenticated;
-- user_id, created_at and read_at come from their defaults: a sender can't backdate a
-- message, file it as someone else, or send it already read.
grant insert (message, path, app_version, user_agent) on public.feedback to authenticated;
grant update (read_at) on public.feedback to authenticated;

create policy own_or_owner_read on public.feedback for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_owner()));
create policy own_insert on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy owner_mark_read on public.feedback for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- Who sent it, from auth.users rather than the request, so it can't be made up. Security
-- definer to read auth.users; it reads only the row's own user.
create function public.feedback_sender()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), nullif(btrim(u.raw_user_meta_data->>'name'), ''), u.email)
  into new.sender
  from auth.users u
  where u.id = new.user_id;
  return new;
end;
$$;
revoke execute on function public.feedback_sender() from public, anon, authenticated;

create trigger feedback_sender before insert on public.feedback
  for each row execute function public.feedback_sender();
