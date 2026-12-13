-- Settings simplification (20261213210000_settings_simple):
--   - Google is owner-only (refused for non-owners, even by service role)
--   - Long Term can't be archived by anyone (and isn't in anyone's archived_tabs)
--   - Chess starts archived for new users and can be unarchived/archived
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213210000_settings_simple.sql. Before then,
-- scripts/check-settings-simple.mjs checks the same on a local PGlite copy.

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);

-- ---- The owner ----------------------------------------------------------------------------

select pg_temp.ok('the owner keeps Google on and can toggle it',
  public.feature_on('google')
  and (public.set_feature('google', false)->>'status') = 'saved'
  and (public.set_feature('google', true)->>'status') = 'saved'
  and public.feature_on('google'));

select pg_temp.ok('nobody has longterm archived',
  not ('longterm' = any ((select archived_tabs from public.settings))));

select pg_temp.ok('set_tab_archived refuses longterm as invalid for the owner too',
  (public.set_tab_archived('longterm', true)->>'status') = 'invalid'
  and not ('longterm' = any ((select archived_tabs from public.settings))));

select pg_temp.ok('the owner can archive and unarchive chess',
  (public.set_tab_archived('chess', true)->>'status') in ('saved', 'unchanged')
  and ('chess' = any ((select archived_tabs from public.settings)))
  and (public.set_tab_archived('chess', false)->>'status') = 'saved'
  and not ('chess' = any ((select archived_tabs from public.settings))));

-- ---- A new user ---------------------------------------------------------------------------

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'settings-simple-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a new user gets Google off and can''t turn it on',
  not public.feature_on('google')
  and (public.set_feature('google', true)->>'status') = 'refused'
  and not public.feature_on('google'));

reset role;
select pg_temp.ok('not even the service key turns Google on for them',
  pg_temp.err(format($$update public.user_features set enabled = true where user_id = %L and feature = 'google'$$, pg_temp.get('other'))) = '42501');
set local role authenticated;

select pg_temp.ok('a new user starts with chess and the owner-only tabs archived',
  (select archived_tabs @> array['chess', 'talos', 'learning', 'behavioral'] from public.settings),
  (select archived_tabs::text from public.settings));

select pg_temp.ok('a new user can unarchive chess and archive it again',
  (public.set_tab_archived('chess', false)->>'status') = 'saved'
  and not ('chess' = any ((select archived_tabs from public.settings)))
  and (public.set_tab_archived('chess', true)->>'status') = 'saved'
  and ('chess' = any ((select archived_tabs from public.settings))));

select pg_temp.ok('a new user can''t archive longterm (via RPC or direct update)',
  (public.set_tab_archived('longterm', true)->>'status') = 'invalid'
  and pg_temp.err($$update public.settings set archived_tabs = array['longterm']$$) = '23514');
