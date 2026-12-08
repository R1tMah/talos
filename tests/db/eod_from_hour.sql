-- The EOD button's start hour (supabase/migrations/20261208170000_eod_from_hour.sql): a whole
-- hour from 17 to 23, set through update_settings, which answers 'invalid' for anything else.
-- The column's check catches a direct update too.

select pg_temp.put('saved', public.update_settings('{"eod_from_hour": 21}') ->> 'status');
select pg_temp.ok('update_settings saves an hour in range',
  pg_temp.get('saved') = 'saved' and (select eod_from_hour from public.settings where id = 1) = 21);
select pg_temp.ok('17 and 23 are the ends of the range',
  public.update_settings('{"eod_from_hour": 17}') ->> 'status' = 'saved'
  and public.update_settings('{"eod_from_hour": 23}') ->> 'status' = 'saved');

select pg_temp.ok('16 is invalid', public.update_settings('{"eod_from_hour": 16}') ->> 'status' = 'invalid');
select pg_temp.ok('midnight is invalid', public.update_settings('{"eod_from_hour": 0}') ->> 'status' = 'invalid');
select pg_temp.ok('a half hour is invalid', public.update_settings('{"eod_from_hour": 21.5}') ->> 'status' = 'invalid');
select pg_temp.ok('a string is invalid, not an exception', public.update_settings('{"eod_from_hour": "21"}') ->> 'status' = 'invalid');
select pg_temp.ok('null is invalid', public.update_settings('{"eod_from_hour": null}') ->> 'status' = 'invalid');
select pg_temp.ok('an invalid hour changes nothing', (select eod_from_hour from public.settings where id = 1) = 23);

select pg_temp.put('rest', public.update_settings('{"rest_seconds": 60}') ->> 'status');
select pg_temp.ok('another setting leaves the hour alone',
  pg_temp.get('rest') = 'saved' and (select eod_from_hour from public.settings where id = 1) = 23);

select pg_temp.ok('a direct update out of range fails the check',
  pg_temp.err($$ update public.settings set eod_from_hour = 24 where id = 1 $$) = '23514');
select pg_temp.ok('a direct null fails',
  pg_temp.err($$ update public.settings set eod_from_hour = null where id = 1 $$) = '23502');
