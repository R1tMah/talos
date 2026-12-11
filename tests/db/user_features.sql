-- Multi-user phase 3: per-user feature switches, the chess username, storage folders per user,
-- and inbox_messages keyed per user.
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261212100000_user_storage, 20261212110000_user_features
-- and 20261212120000_inbox_messages_per_user. Until then this file fails (there is no
-- user_features table). Before then, scripts/check-user-storage.mjs checks the same on a
-- local copy.
-- The Plaid checks pass only once 20261213110000_plaid_owner_only is applied too (until then
-- a second login can still turn plaid on); scripts/check-plaid-owner-only.mjs checks it locally.
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);

-- ---- The owner ---------------------------------------------------------------------------

select pg_temp.ok('the owner has every switch on',
  (select count(*) = 4 and bool_and(enabled) from public.user_features));
select pg_temp.ok('feature_on answers for the owner',
  public.feature_on('google') and public.feature_on('plaid') and public.feature_on('portfolio') and public.feature_on('custom_tools'));
select pg_temp.ok('the owner keeps their chess.com username',
  (select chess_username from public.settings) = 'ChessM12326');

-- The owner's resume from before per-user folders: <application id>/<file id>.pdf.
select pg_temp.put('app', public.save_application('Zz Old Path Co', 'SWE', '2099-11-01', 'Applied', null)::jsonb->'row'->>'id');
select pg_temp.put('old', pg_temp.get('app') || '/' || gen_random_uuid()::text || '.pdf');
reset role;
insert into storage.objects (bucket_id, name, metadata)
values ('resumes', pg_temp.get('old'), jsonb_build_object('size', 1200, 'mimetype', 'application/pdf'));
insert into public.application_resumes (application_id, pdf_path, pdf_name, user_id)
values (pg_temp.get('app')::uuid, pg_temp.get('old'), 'zz_old_path.pdf', pg_temp.get('owner')::uuid);
-- The same old shape with no row pointing at it.
select pg_temp.put('stray', gen_random_uuid()::text || '/' || gen_random_uuid()::text || '.pdf');
insert into storage.objects (bucket_id, name, metadata) values ('resumes', pg_temp.get('stray'), '{}');
set local role authenticated;

select pg_temp.ok('the owner still reads a resume saved at the old path',
  exists (select 1 from storage.objects where bucket_id = 'resumes' and name = pg_temp.get('old')));
select pg_temp.ok('an old-path file no row of theirs points at is not readable',
  not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = pg_temp.get('stray')));
select pg_temp.ok('the owner uploads into their own folder',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
    pg_temp.get('owner') || '/' || pg_temp.get('app') || '/' || gen_random_uuid() || '.pdf')) is null);

-- An inbox message the owner's scan saw.
reset role;
insert into public.inbox_messages (message_id, kind, user_id)
values ('zz-same-msg', 'rejection', pg_temp.get('owner')::uuid), ('zz-owner-msg', 'rejection', pg_temp.get('owner')::uuid);
set local role authenticated;

-- ---- A second login ----------------------------------------------------------------------

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'features-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a new login starts with every switch off',
  (select count(*) = 4 and not bool_or(enabled) and bool_and(user_id = pg_temp.get('other')::uuid) from public.user_features));
select pg_temp.ok('...and no chess username, so chess is off',
  (select chess_username is null from public.settings));

select pg_temp.put('g', public.set_feature('google', true)::text);
select pg_temp.ok('they turn Google on themselves',
  pg_temp.get('g')::jsonb->>'status' = 'saved' and public.feature_on('google'), pg_temp.get('g'));
-- (A check in the same statement as its write can't see it, so each write is its own statement.)
select pg_temp.put('g', public.set_feature('google', false)::text);
select pg_temp.ok('and off again', pg_temp.get('g')::jsonb->>'status' = 'saved' and not public.feature_on('google'));
select pg_temp.ok('Plaid is refused: Finances is the owner''s only',
  public.set_feature('plaid', true)->>'status' = 'refused' and not public.feature_on('plaid'));
select pg_temp.ok('Portfolio is refused: it is the owner''s only',
  public.set_feature('portfolio', true)->>'status' = 'refused' and not public.feature_on('portfolio'));
select pg_temp.ok('Custom tools are refused too',
  public.set_feature('custom_tools', true)->>'status' = 'refused' and not public.feature_on('custom_tools'));
select pg_temp.ok('an unknown feature is invalid',
  public.set_feature('nope', true)->>'status' = 'invalid');
select pg_temp.ok('the switches can''t be written directly',
  pg_temp.err($$update public.user_features set enabled = true where feature = 'portfolio'$$) = '42501'
  and pg_temp.err($$insert into public.user_features (feature, enabled) values ('portfolio', true)$$) = '42501');
select pg_temp.ok('the owner''s switches are not theirs to read',
  not exists (select 1 from public.user_features where user_id <> pg_temp.get('other')::uuid));

reset role;
select pg_temp.ok('even the server can''t switch Portfolio on for them',
  pg_temp.err(format($$update public.user_features set enabled = true where user_id = %L and feature = 'portfolio'$$, pg_temp.get('other'))) = '42501');
select pg_temp.ok('or Plaid',
  pg_temp.err(format($$update public.user_features set enabled = true where user_id = %L and feature = 'plaid'$$, pg_temp.get('other'))) = '42501');
set local role authenticated;

select pg_temp.ok('a chess username in the wrong shape is invalid',
  public.update_settings('{"chess_username": "not a name!"}')->>'status' = 'invalid');
select pg_temp.put('c', public.update_settings('{"chess_username": "zz_player-1"}')::text);
select pg_temp.ok('a chess username saves',
  pg_temp.get('c')::jsonb->>'status' = 'saved' and (select chess_username from public.settings) = 'zz_player-1', pg_temp.get('c'));
select pg_temp.put('c', public.update_settings('{"chess_username": ""}')::text);
select pg_temp.ok('an empty one turns chess off',
  pg_temp.get('c')::jsonb->>'status' = 'saved' and (select chess_username is null from public.settings), pg_temp.get('c'));

-- Storage: their own folder only.
select pg_temp.ok('they read none of the owner''s files, old path or new',
  not exists (select 1 from storage.objects where bucket_id in ('resumes', 'job-attachments', 'letter-pictures')));
select pg_temp.put('app2', public.save_application('Zz Second Co', 'SWE', '2099-11-01', 'Applied', null)::jsonb->'row'->>'id');
select pg_temp.ok('they upload into their own folder',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
    pg_temp.get('other') || '/' || pg_temp.get('app2') || '/' || gen_random_uuid() || '.pdf')) is null);
select pg_temp.ok('not into the owner''s',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
    pg_temp.get('owner') || '/' || pg_temp.get('app2') || '/' || gen_random_uuid() || '.pdf')) = '42501');
select pg_temp.ok('nor at the old path',
  pg_temp.err(format($$insert into storage.objects (bucket_id, name, metadata) values ('resumes', %L, '{}')$$,
    pg_temp.get('app2') || '/' || gen_random_uuid() || '.pdf')) = '42501');
select pg_temp.ok('they can''t attach the owner''s old file to their own application',
  public.attach_resume_pdf(pg_temp.get('app2')::uuid, null, pg_temp.get('old'))->>'status' = 'invalid');

-- inbox_messages: the same Gmail message id, for each user.
reset role;
select pg_temp.ok('a second user''s scan can remember a message id the owner''s already has',
  pg_temp.err(format($$insert into public.inbox_messages (message_id, kind, user_id) values ('zz-same-msg', 'confirmation', %L)$$,
    pg_temp.get('other'))) is null);
select pg_temp.ok('but not twice for the same user',
  pg_temp.err(format($$insert into public.inbox_messages (message_id, kind, user_id) values ('zz-same-msg', 'confirmation', %L)$$,
    pg_temp.get('other'))) = '23505');
select pg_temp.ok('a pending update points at its own user''s message',
  pg_temp.err(format($$insert into public.pending_inbox_updates (message_id, kind, company, role, email_date, proposed_status, user_id)
    values ('zz-same-msg', 'confirmation', 'Zz Co', 'SWE', '2099-01-06', 'Applied', %L)$$, pg_temp.get('other'))) is null);
select pg_temp.ok('...never at another user''s',
  pg_temp.err(format($$insert into public.pending_inbox_updates (message_id, kind, company, role, email_date, proposed_status, user_id)
    values ('zz-owner-msg', 'confirmation', 'Zz Co', 'SWE', '2099-01-06', 'Applied', %L)$$, pg_temp.get('other'))) = '23503');
set local role authenticated;

select pg_temp.ok('each user sees only their own copy of the message',
  (select count(*) = 1 and bool_and(kind = 'confirmation') from public.inbox_messages where message_id = 'zz-same-msg'));
