-- Letter pictures (20261127100000, per user since 20261212100000_user_storage): the owner can
-- add pictures to a new or sealed letter but can't read, list or sign them until the letter
-- is open; an open letter's pictures can be read but not added to or deleted from the app;
-- paths that aren't <user id>/<letter id>/<name>.jpg are refused or simply match nothing,
-- without errors. Pictures saved before then, at <letter id>/<name>.jpg, still open.
--
-- Fails until the owner applies 20261212100000_user_storage (new pictures went to
-- <letter id>/<name>.jpg before it).
--
-- Objects are written straight into storage.objects here (what the Storage API does
-- under the owner's role), so the policies are what's tested, not the API.

select pg_temp.put('me', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('sealed', '11111111-2222-4333-8444-555555555551');
select pg_temp.put('opened', '11111111-2222-4333-8444-555555555552');
select pg_temp.put('new', '11111111-2222-4333-8444-555555555553');

-- A sealed letter with one picture marker, sealed with an id the app chose.
select pg_temp.ok('a letter can be sealed with an id the app chose',
  pg_temp.err(format(
    'insert into public.future_letters (id, body, deliver_at) values (%L, %L, now() + interval ''1 year'')',
    pg_temp.get('sealed'), 'ZZ before' || chr(10) || '[[picture:' || pg_temp.get('me') || '/' || pg_temp.get('sealed') || '/a.jpg]]' || chr(10) || 'after'
  )) is null);

-- A letter that will be opened below; sealed for now so its picture can be added.
select pg_temp.ok('a second letter seals',
  pg_temp.err(format(
    'insert into public.future_letters (id, body, deliver_at) values (%L, %L, now() + interval ''1 year'')',
    pg_temp.get('opened'), '[[picture:' || pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg]]'
  )) is null);

-- ---- Adding ----------------------------------------------------------------------------

select pg_temp.ok('a picture can be added for a letter that does not exist yet',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', pg_temp.get('me') || '/' || pg_temp.get('new') || '/n.jpg')) is null);
select pg_temp.ok('a picture can be added to a sealed letter',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', pg_temp.get('me') || '/' || pg_temp.get('sealed') || '/a.jpg')) is null);
select pg_temp.ok('a picture can be added to the letter that is about to open',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg')) is null);
select pg_temp.ok('a picture at the old path, outside the user''s folder, is refused',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', pg_temp.get('new') || '/old.jpg')) = '42501');
select pg_temp.ok('a picture in another user''s folder is refused',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', gen_random_uuid() || '/' || pg_temp.get('new') || '/x.jpg')) = '42501');
select pg_temp.ok('a path whose folder is not a uuid is refused',
  pg_temp.err('insert into storage.objects (bucket_id, name) values (''letter-pictures'', ''not-a-uuid/x.jpg'')') = '42501');
select pg_temp.ok('a path that is not <user id>/<letter id>/<name>.jpg is refused',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', pg_temp.get('me') || '/' || pg_temp.get('new') || '/deep/x.jpg')) = '42501');

-- ---- Reading a sealed letter's pictures ------------------------------------------------

select pg_temp.ok('a sealed letter''s picture cannot be read',
  not exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('sealed') || '/a.jpg'));
select pg_temp.ok('a picture for a letter not sealed yet cannot be read either',
  not exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('new') || '/n.jpg'));
select pg_temp.ok('listing the bucket shows no sealed picture',
  not exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name like pg_temp.get('me') || '/11111111-2222-4333-8444-%'));
-- Supabase blocks plain SQL deletes on storage tables unless this is set; the policies
-- are what's under test, so let the statements through.
select set_config('storage.allow_delete_query', 'true', true);
-- A data-modifying WITH has to be the top-level statement.
with d as (delete from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('sealed') || '/a.jpg' returning name)
select pg_temp.put('sealed_del', count(*)::text) from d;
select pg_temp.ok('a delete does not hand back (or reach) a sealed picture''s row',
  pg_temp.get('sealed_del') = '0', pg_temp.get('sealed_del'));

-- Counting is allowed, without the body.
select pg_temp.ok('a sealed letter''s pictures are counted',
  (select n from public.letter_picture_counts() where id = pg_temp.get('sealed')::uuid) = 1);
select pg_temp.ok('the body still cannot be selected',
  pg_temp.err('select body from public.future_letters') = '42501');

-- ---- The letter opens (as the server would) --------------------------------------------

reset role;
update public.future_letters set deliver_at = now() - interval '1 minute', written_at = now() - interval '1 day', opened_at = now()
where id = pg_temp.get('opened')::uuid;
set local role authenticated;

select pg_temp.ok('an open letter''s picture can be read',
  exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg'));
reset role;
insert into storage.objects (bucket_id, name) values ('letter-pictures', pg_temp.get('opened') || '/before.jpg');
set local role authenticated;
select pg_temp.ok('an open letter''s picture saved at the old path (no user folder) can still be read',
  exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('opened') || '/before.jpg'));
select pg_temp.ok('the sealed letter''s picture still cannot',
  not exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('sealed') || '/a.jpg'));
select pg_temp.ok('an open letter is not counted as sealed',
  not exists (select 1 from public.letter_picture_counts() where id = pg_temp.get('opened')::uuid));
select pg_temp.ok('no picture can be added to an open letter',
  pg_temp.err(format('insert into storage.objects (bucket_id, name) values (''letter-pictures'', %L)', pg_temp.get('me') || '/' || pg_temp.get('opened') || '/late.jpg')) = '42501');

select pg_temp.err(format('update storage.objects set name = %L where bucket_id = ''letter-pictures'' and name = %L',
  pg_temp.get('me') || '/' || pg_temp.get('opened') || '/moved.jpg', pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg'));
select pg_temp.ok('a picture cannot be renamed or replaced (no UPDATE policy)',
  exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg'));

-- Supabase blocks plain SQL deletes on storage tables unless this is set; the policies
-- are what's under test, so allow the statement through.
select set_config('storage.allow_delete_query', 'true', true);
select pg_temp.err(format('delete from storage.objects where bucket_id = ''letter-pictures'' and name = %L', pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg'));
select pg_temp.ok('an open letter''s picture cannot be deleted from the app',
  exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = pg_temp.get('me') || '/' || pg_temp.get('opened') || '/b.jpg'));

-- ---- Paths that aren't a letter's ------------------------------------------------------

reset role;
insert into storage.objects (bucket_id, name) values ('letter-pictures', 'not-a-uuid/x.jpg');
set local role authenticated;

select pg_temp.ok('a picture under a non-uuid folder is never readable, and reading does not raise',
  pg_temp.err('select count(*) from storage.objects where bucket_id = ''letter-pictures''') is null
  and not exists (select 1 from storage.objects where bucket_id = 'letter-pictures' and name = 'not-a-uuid/x.jpg'));
select pg_temp.ok('a non-uuid folder reads as no letter',
  public.letter_picture_letter('not-a-uuid/x.jpg') is null
  and public.letter_picture_letter('x.jpg') is null
  and public.letter_picture_letter(pg_temp.get('new') || '/n.jpg') = pg_temp.get('new')::uuid
  and public.letter_picture_letter(pg_temp.get('me') || '/' || pg_temp.get('new') || '/n.jpg') = pg_temp.get('new')::uuid);

-- ---- A deleted letter's id is never used again -------------------------------------------
-- Otherwise: delete a sealed letter (its pictures still in its folder), seal a new letter
-- under the same id for tomorrow, and the old pictures open with it, early.

select pg_temp.ok('the owner cannot see the used-ids table',
  pg_temp.err('select id from public.future_letter_ids') = '42501');
select pg_temp.put('del_sealed', coalesce(pg_temp.err(format('delete from public.future_letters where id = %L', pg_temp.get('sealed'))), 'ok'));
select pg_temp.ok('a sealed letter can be deleted directly', pg_temp.get('del_sealed') = 'ok', pg_temp.get('del_sealed'));
select pg_temp.ok('a new letter cannot reuse the deleted letter''s id',
  pg_temp.err(format('insert into public.future_letters (id, body, deliver_at) values (%L, ''again'', now() + interval ''1 day'')', pg_temp.get('sealed'))) = '23505');
select pg_temp.ok('nor can a new letter reuse a live letter''s id',
  pg_temp.err(format('insert into public.future_letters (id, body, deliver_at) values (%L, ''again'', now() + interval ''1 day'')', pg_temp.get('opened'))) = '23505');

reset role;
select pg_temp.ok('the deletion is recorded, so the server removes its pictures',
  exists (select 1 from public.future_letter_ids where id = pg_temp.get('sealed')::uuid and deleted_at is not null and pictures_removed_at is null));
set local role authenticated;
