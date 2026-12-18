-- onboarding_events accepts 'season_skipped': Skip for now on either onboarding season screen.
-- Only widens the check; every name it accepted before is still accepted, so the running code
-- keeps working. The list is the one in 20261213230000_season_banner.sql, plus season_skipped.

alter table public.onboarding_events drop constraint onboarding_events_name_check;
alter table public.onboarding_events add constraint onboarding_events_name_check
  check (name in ('install_page_viewed', 'signed_up', 'intent_chosen', 'season_created', 'season_written',
    'season_banner', 'tabs_set', 'first_log', 'notifications', 'second_path_banner', 'quick_log_redirect',
    'season_skipped'));
