-- Keeps every account's Home as it is now that Preparation, Contacts and Resume have switches of
-- their own (20261225180000_archivable_career_modules). Until now their cards showed exactly while
-- Applications did, so an account with Applications archived didn't see them: it gets all three
-- archived too. An account with Applications on keeps all three on. Settings changes aren't undoable,
-- and this one changes nothing anyone sees. On its own, per CLAUDE.md (backfill: checklist item 4).
-- Prod's current code ignores keys it doesn't know, so it keeps working.

update public.settings
set archived_tabs = array(select distinct t from unnest(archived_tabs || array['prep', 'contacts', 'resume']) as t order by t)
where 'applications' = any (archived_tabs)
  and not (archived_tabs @> array['prep', 'contacts', 'resume']);
