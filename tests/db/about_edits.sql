-- Settings > About edits (supabase/migrations/20261208100000_about_edits.sql): one row, the
-- owner reads and updates it, nobody inserts or deletes, and texts must be an object.

select pg_temp.ok('the owner reads the one row', (select count(*) from public.about_edits) = 1);

update public.about_edits set texts = '{"runs": "Just my runs."}', updated_at = now() where id = 1;
select pg_temp.ok('the owner saves an edit', (select texts->>'runs' from public.about_edits where id = 1) = 'Just my runs.');

select pg_temp.ok('texts must be an object',
  pg_temp.err($$ update public.about_edits set texts = '["runs"]' where id = 1 $$) = '23514');
select pg_temp.ok('no second row', pg_temp.err($$ insert into public.about_edits (id) values (2) $$) is not null);
select pg_temp.ok('the row can''t be deleted',
  pg_temp.err($$ delete from public.about_edits where id = 1 $$) is not null
  or (select count(*) from public.about_edits) = 1);

-- Another signed-in user sees nothing and changes nothing.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select pg_temp.put('other_sees', (select count(*) from public.about_edits)::text);
update public.about_edits set texts = '{"runs": "not yours"}' where id = 1;
select set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
select pg_temp.ok('another user can''t read it', pg_temp.get('other_sees') = '0');
select pg_temp.ok('another user can''t change it', (select texts->>'runs' from public.about_edits where id = 1) = 'Just my runs.');
