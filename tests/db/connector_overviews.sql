-- The Claude connector's overview figures (supabase/migrations/20261130160100_connector_overviews.sql;
-- spec: tmp/builders/connector-spec-v2.md, slice 1b tests 1-7). Its own data in 2099, so the
-- owner's real entries can't change the numbers; lifts use names no real lift has.
--
-- The week ending 2099-01-14 is Jan 8-14; the previous week is Jan 1-7.

select public.save_weight(p_date => '2099-01-02', p_weight_lb => 182);
select public.save_weight(p_date => '2099-01-04', p_weight_lb => 181);
select public.save_weight(p_date => '2099-01-09', p_weight_lb => 180.4);
select public.save_weight(p_date => '2099-01-11', p_weight_lb => 180);
select public.save_weight(p_date => '2099-01-13', p_weight_lb => 179.8);
-- Undone, so left out everywhere.
select public.delete_weight((public.save_weight(p_date => '2099-01-10', p_weight_lb => 150)->'row'->>'id')::uuid);

select public.log_food(p_date => '2099-01-09', p_description => 'zz a', p_calories => 1800, p_protein_g => 150);
select public.log_food_estimate(p_date => '2099-01-09', p_description => 'zz b', p_calories_low => 300, p_calories_high => 500,
                                p_protein_low => 20, p_protein_high => 40);
select public.log_food(p_date => '2099-01-10', p_description => 'zz c', p_calories => 2000, p_protein_g => 140);
select public.log_food(p_date => '2099-01-03', p_description => 'zz d', p_calories => 2500, p_protein_g => 120);

select public.import_liftoff('[
  {"date":"2099-01-03","started":"2099-01-03 18:00:00","duration":"1h","workout":"Push","exercise":"ZZ Overview Press","order":1,"weight":100,"reps":5,"distance":null,"seconds":null,"rpe":null,"notes":null},
  {"date":"2099-01-03","started":"2099-01-03 18:00:00","duration":"1h","workout":"Push","exercise":"ZZ Overview Press","order":2,"weight":90,"reps":8,"distance":null,"seconds":null,"rpe":null,"notes":null},
  {"date":"2099-01-04","started":"2099-01-04 18:00:00","duration":"1h","workout":"Pull","exercise":"ZZ Overview Pullup","order":1,"weight":null,"reps":8,"distance":null,"seconds":null,"rpe":null,"notes":null},
  {"date":"2099-01-04","started":"2099-01-04 18:00:00","duration":"1h","workout":"Pull","exercise":"ZZ Overview Pullup","order":2,"weight":null,"reps":10,"distance":null,"seconds":null,"rpe":null,"notes":null},
  {"date":"2099-01-09","started":"2099-01-09 18:00:00","duration":"1h","workout":"Push","exercise":"ZZ Overview Press","order":1,"weight":105,"reps":5,"distance":null,"seconds":null,"rpe":null,"notes":null},
  {"date":"2099-01-09","started":"2099-01-09 18:00:00","duration":"1h","workout":"Push","exercise":"zz overview press","order":2,"weight":95,"reps":8,"distance":null,"seconds":null,"rpe":null,"notes":null},
  {"date":"2099-01-12","started":"2099-01-12 18:00:00","duration":"1h","workout":"Pull","exercise":"ZZ Overview Pullup","order":1,"weight":null,"reps":12,"distance":null,"seconds":null,"rpe":null,"notes":null}
]'::jsonb);

insert into public.leetcode_log (logical_date, title, result) values ('2099-01-09', 'ZZ Two Sum', 'solved'), ('2099-01-10', 'ZZ Two Sum', 'optimal');
select public.log_spending('2099-01-09', 12.50, 'zz lunch', 'Food & drink');
select public.log_spending('2099-01-10', 30, 'zz thing', 'Other');
select pg_temp.put('app', public.save_application('Zz Overview Co', 'SWE', '2099-01-09', 'Applied', null)::jsonb->'row'->>'id');
select public.log_callback('2099-01-11', 'Zz Overview Co', 'Recruiter call', null, null, null);
-- Coming up is as of today, whichever week is asked for: one due in 2 days shows, one due the
-- day after the asked week (but far from today) doesn't.
select public.add_reminder(p_body => 'zz overview follow up', p_date => public.owner_today(), p_due => public.owner_today() + 2);
select public.add_reminder(p_body => 'zz overview later', p_date => '2099-01-01', p_due => '2099-01-15');
-- A long-term reminder not shown yet (show-from in 3 days) stays out, as on the banner.
select public.add_reminder(p_body => 'zz overview not yet', p_date => public.owner_today(), p_due => public.owner_today() + 5, p_surface => public.owner_today() + 3);

select pg_temp.put('wk', public.connector_week_overview('2099-01-14', public.owner_today())::text);
create function pg_temp.wk(p_path text[]) returns jsonb language sql as $$ select (pg_temp.get('wk'))::jsonb #> p_path $$;

-- 1. A week with nothing in it: every section is null (the connector says "no entries"), never 0.
select pg_temp.ok('1 an empty week has no section, not zeros',
  (select bool_and(public.connector_week('2098-06-08', '2098-06-14')->k = 'null'::jsonb)
   from unnest(array['weight', 'nutrition', 'gym', 'applications_sent', 'callbacks', 'leetcode', 'spending']) k),
  public.connector_week('2098-06-08', '2098-06-14')::text);

-- 2 and 4. The week is the 7 days ending on the day, and the previous week is the 7 before it.
select pg_temp.ok('2 the week is the 7 days ending on the day, as the weekly email',
  pg_temp.wk('{this_week,from}') = '"2099-01-08"' and pg_temp.wk('{this_week,to}') = '"2099-01-14"');
select pg_temp.ok('4 the previous week is always included: the 7 days before',
  pg_temp.wk('{previous_week,from}') = '"2099-01-01"' and pg_temp.wk('{previous_week,to}') = '"2099-01-07"'
  and pg_temp.wk('{previous_week,weight,entries}') = '2');

-- 3. Averages and totals match a hand-computed sum.
select pg_temp.ok('3 weight: entries, average and change from last week',
  pg_temp.wk('{this_week,weight,entries}') = '3'
  and (pg_temp.wk('{this_week,weight,avg_lb}'))::numeric = 180.1        -- (180.4 + 180 + 179.8) / 3
  and (pg_temp.wk('{previous_week,weight,avg_lb}'))::numeric = 181.5    -- (182 + 181) / 2
  and (pg_temp.wk('{change,weight_avg_lb}'))::numeric = -1.4,           -- 180.067 - 181.5
  pg_temp.get('wk'));
select pg_temp.ok('3 nutrition: days logged, averages, estimates and the saved targets',
  pg_temp.wk('{this_week,nutrition,days_logged}') = '2'
  and (pg_temp.wk('{this_week,nutrition,avg_calories}'))::numeric = 2100    -- (2200 + 2000) / 2
  and (pg_temp.wk('{this_week,nutrition,avg_protein_g}'))::numeric = 160    -- (180 + 140) / 2
  and pg_temp.wk('{this_week,nutrition,estimates}') = '1'
  and pg_temp.wk('{this_week,nutrition,entries}') = '3'
  and (pg_temp.wk('{change,avg_calories}'))::numeric = -400
  and (select (t.calorie_target, t.protein_target_g) = ((pg_temp.wk('{this_week,nutrition,targets,0,calories}'))::int,
                                                        (pg_temp.wk('{this_week,nutrition,targets,0,protein_g}'))::int)
       from public.targets_for('2099-01-10') t));
select pg_temp.ok('3 gym, LeetCode and spending counts and totals',
  pg_temp.wk('{this_week,gym,workouts}') = '2' and pg_temp.wk('{this_week,gym,days_trained}') = '2'
  and pg_temp.wk('{this_week,leetcode,attempts}') = '2' and pg_temp.wk('{this_week,leetcode,problems}') = '1'
  and (pg_temp.wk('{this_week,spending,total}'))::numeric = 42.50 and pg_temp.wk('{this_week,spending,entries}') = '2');
select pg_temp.ok('3 recruiting: the application sent, the callback, and a reminder coming up by today (not one due after the asked week)',
  jsonb_array_length(pg_temp.wk('{this_week,applications_sent}')) = 1
  and pg_temp.wk('{this_week,callbacks,0,company}') = '"Zz Overview Co"'
  and pg_temp.wk('{reminders_coming_up}') @> '[{"body": "zz overview follow up"}]'
  and not pg_temp.wk('{reminders_coming_up}') @> '[{"body": "zz overview later"}]'
  and not pg_temp.wk('{reminders_coming_up}') @> '[{"body": "zz overview not yet"}]');

-- A status change is dated by when it was logged (today, by the 4am day).
select public.update_application(p_id => pg_temp.get('app')::uuid, p_company => 'Zz Overview Co', p_position => 'SWE',
                                 p_applied_date => '2099-01-09', p_status => 'Interviewing', p_resume_name => null);
select pg_temp.ok('3 a status change shows in the week it was logged',
  public.connector_week(public.owner_today() - 6, public.owner_today())->'status_changes'
    @> '[{"company": "Zz Overview Co", "from": "Applied", "to": "Interviewing"}]');

-- 5. The estimated 1RM is the Lifts tab's, and bodyweight lifts use most reps.
select pg_temp.ok('5 each lift: best set and e1RM against last week (weight × (1 + reps / 30))',
  (select (l->'this_week'->>'e1rm')::numeric = 122.5          -- 105 × (1 + 5/30)
      and (l->'previous_week'->>'e1rm')::numeric = 116.7      -- 100 × (1 + 5/30)
      and (l->'this_week'->>'best_weight')::numeric = 105 and (l->'this_week'->>'best_reps')::int = 5
      and (l->>'change')::numeric = 5.8
      and (l->>'bodyweight')::boolean = false
   from jsonb_array_elements(pg_temp.wk('{lifts}')) l where l->>'exercise' ilike 'zz overview press'));
select pg_temp.ok('5 a bodyweight lift is compared by most reps in a set',
  (select (l->>'bodyweight')::boolean and (l->'this_week'->>'max_reps')::int = 12 and (l->'previous_week'->>'max_reps')::int = 10
      and (l->>'change')::int = 2 and l->'this_week'->'e1rm' = 'null'::jsonb
   from jsonb_array_elements(pg_temp.wk('{lifts}')) l where l->>'exercise' = 'ZZ Overview Pullup'));
select pg_temp.ok('5 names differing only in case are one lift',
  (select count(*) from jsonb_array_elements(pg_temp.wk('{lifts}')) l where l->>'exercise' ilike 'zz overview press') = 1);

-- 7. Weekly rows per 7 days from the start; monthly rows with their own day counts.
select pg_temp.put('wp', public.connector_period('2099-01-01', '2099-01-14', false, 5)::text);
select pg_temp.ok('period: one row per week, with days, averages and the top lifts',
  (pg_temp.get('wp'))::jsonb->>'bucket' = 'week'
  and jsonb_array_length((pg_temp.get('wp'))::jsonb->'rows') = 2
  and (pg_temp.get('wp'))::jsonb #>> '{rows,1,weight_days}' = '3'
  and (pg_temp.get('wp'))::jsonb #>> '{rows,1,days}' = '7'
  and ((pg_temp.get('wp'))::jsonb #>> '{rows,1,avg_weight_lb}')::numeric = 180.1
  and (pg_temp.get('wp'))::jsonb #>> '{rows,0,food_days}' = '1'
  and (pg_temp.get('wp'))::jsonb #>> '{rows,1,workouts}' = '2'
  and jsonb_array_length((pg_temp.get('wp'))::jsonb->'top_lifts') = 2,
  pg_temp.get('wp'));
select pg_temp.put('mp', public.connector_period('2099-01-01', '2099-03-14', true, 5)::text);
select pg_temp.ok('7 monthly rows: calendar months, the last cut to the period, an empty month has nulls',
  (pg_temp.get('mp'))::jsonb->>'bucket' = 'month'
  and jsonb_array_length((pg_temp.get('mp'))::jsonb->'rows') = 3
  and (pg_temp.get('mp'))::jsonb #>> '{rows,1,days}' = '28'
  and (pg_temp.get('mp'))::jsonb #>> '{rows,2,to}' = '2099-03-14'
  and (pg_temp.get('mp'))::jsonb #> '{rows,1,avg_weight_lb}' = 'null'::jsonb
  and (pg_temp.get('mp'))::jsonb #>> '{rows,1,weight_days}' = '0');

-- lift_history: every session, paged, with the total.
select pg_temp.ok('lift sessions: oldest first, a page at a time, with the total',
  (public.connector_lift_sessions('zz overview press', null, null, null, null, 25)->>'total')::int = 2
  and jsonb_array_length(public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 1)->'sessions') = 1
  and public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 1) #>> '{sessions,0,date}' = '2099-01-09');
select pg_temp.ok('lift sessions: an unknown name lists the names that contain it',
  public.connector_lift_sessions('zz overview', null, null, null, null, 25)->'exercise' = 'null'::jsonb
  and public.connector_lift_sessions('zz overview', null, null, null, null, 25)->'candidates' @> '["ZZ Overview Pullup"]');

-- The first page's fingerprint, as the token carries it; unchanged history matches it.
select pg_temp.put('through', public.connector_lift_sessions('zz overview press', null, null, null, null, 1)->>'through_key');
select pg_temp.ok('lift sessions: with nothing changed, the next page''s before_key matches the token''s fingerprint',
  public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 1)->>'before_key' = pg_temp.get('through'));
-- An older session imported between pages (its own statement, so the reads below see it).
select public.import_liftoff('[{"date":"2098-12-01","started":"2098-12-01 18:00:00","duration":"1h","workout":"Push","exercise":"ZZ Overview Press","order":1,"weight":95,"reps":5,"distance":null,"seconds":null,"rpe":null,"notes":null}]'::jsonb);
select pg_temp.ok('lift sessions: after an older import, the cursor still starts after the last session shown, and shown_before counts the new one',
  public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 25) #>> '{sessions,0,date}' = '2099-01-09'
  and (public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 25)->>'shown_before')::int = 2
  and (public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 25)->>'total')::int = 3
  -- ...and the history behind the cursor no longer matches the token, so the connector says start again.
  and public.connector_lift_sessions('zz overview press', null, null, '2099-01-03', '2099-01-03 18:00:00', 25)->>'before_key' <> pg_temp.get('through'));

-- 5. The 1RM is the Lifts tab's e1rm() to the tenth (same double-precision steps, half up):
-- 67.5 × 1 = 69.8 and 55.5 × 19 = 90.6, as lib/liftoff.ts gives them.
select pg_temp.ok('5 e1RM matches the Lifts tab to the tenth',
  public.connector_e1rm(67.5, 1) = 69.8 and public.connector_e1rm(55.5, 19) = 90.6 and public.connector_e1rm(105, 5) = 122.5
  and public.connector_e1rm(0, 5) is null and public.connector_e1rm(100, 0) is null and public.connector_e1rm(null, 5) is null);

-- 9. The owner's words for a period: weight notes and breaks, never a journal.
select public.add_note(p_kind => 'weight', p_date => '2099-01-09', p_body => 'zz overview weight note');
select public.add_note(p_kind => 'journal', p_date => '2099-01-09', p_body => 'zz overview journal entry');
select public.save_break(p_start => '2099-01-05', p_end => '2099-01-10', p_label => 'ZZ overview break');
select pg_temp.ok('9 period words: the weight note and the break, and no journal text',
  public.connector_period_words('2099-01-01', '2099-01-14')->'weight_notes' @> '[{"text": "zz overview weight note"}]'
  and public.connector_period_words('2099-01-01', '2099-01-14')->'breaks' @> '[{"label": "ZZ overview break"}]'
  and public.connector_period_words('2099-01-01', '2099-01-14')::text not like '%zz overview journal entry%',
  public.connector_period_words('2099-01-01', '2099-01-14')::text);

-- Read-only: none of these wrote an actions row.
select pg_temp.put('acts', (select count(*) from public.actions)::text);
select public.connector_week_overview('2099-01-14', public.owner_today()), public.connector_period('2099-01-01', '2099-03-14', true, 5),
       public.connector_lift_sessions('zz overview press', null, null, null, null, 25);
select pg_temp.ok('the overview functions write nothing',
  (select count(*) from public.actions)::text = pg_temp.get('acts'));

-- Access: the owner can run them; anon can't.
select pg_temp.ok('anon cannot run the overview functions',
  not has_function_privilege('anon', 'public.connector_week_overview(date, date)', 'execute')
  and not has_function_privilege('anon', 'public.connector_period(date, date, boolean, int)', 'execute')
  and not has_function_privilege('anon', 'public.connector_period_words(date, date)', 'execute')
  and not has_function_privilege('anon', 'public.connector_lift_sessions(text, date, date, date, text, int)', 'execute')
  and has_function_privilege('authenticated', 'public.connector_week_overview(date, date)', 'execute'));
