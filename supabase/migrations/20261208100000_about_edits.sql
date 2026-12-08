-- Settings > About, as the owner edits it. One row of settings:
-- texts = { "<key>": "<text>", ... }, where a key is "general", a tab's key from ABOUT_TABS
-- or "watch:<kind>" (lib/about.ts). A key that isn't in it shows the built-in text, so an
-- empty object means "About as shipped". The app saves only known keys, each at most
-- 4,000 characters; the size check here is a backstop.

create table public.about_edits (
  id int primary key default 1 check (id = 1),
  texts jsonb not null default '{}' check (jsonb_typeof(texts) = 'object' and pg_column_size(texts) <= 262144),
  updated_at timestamptz not null default now()
);
insert into public.about_edits default values;

alter table public.about_edits enable row level security;
grant select on public.about_edits to authenticated;
grant update (texts, updated_at) on public.about_edits to authenticated;
create policy owner_read on public.about_edits for select to authenticated using ((select public.is_owner()));
create policy owner_update on public.about_edits for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
