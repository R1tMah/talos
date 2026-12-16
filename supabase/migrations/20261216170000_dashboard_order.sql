create table public.dashboard_order (
  user_id uuid primary key default public.default_user_id() references auth.users(id),
  card_ids text[] not null
);

alter table public.dashboard_order enable row level security;
grant select, insert, update (card_ids) on public.dashboard_order to authenticated;
create policy read_order on public.dashboard_order for select to authenticated
  using (user_id = (select auth.uid()));
create policy create_order on public.dashboard_order for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy change_order on public.dashboard_order for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
