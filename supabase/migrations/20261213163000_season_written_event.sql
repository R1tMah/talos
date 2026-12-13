-- The season step logs season_written (goal count, whether the opening note was filled, total
-- characters; never the text). The events table only takes names it lists, so add it.
alter table public.onboarding_events drop constraint onboarding_events_name_check;
alter table public.onboarding_events add constraint onboarding_events_name_check
  check (name in ('install_page_viewed', 'signed_up', 'season_created', 'season_written', 'tabs_set',
    'first_log', 'notifications', 'second_path_banner'));
