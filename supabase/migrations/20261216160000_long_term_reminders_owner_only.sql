-- Keep the existing user_id policies in force, including for the owner.
create policy long_term_reminders_owner_only on public.reminders
  as restrictive for all to authenticated
  using (surface_date is null or (select public.is_owner()))
  with check (surface_date is null or (select public.is_owner()));
