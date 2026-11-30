-- The Claude connector's overview reads (lib/connector/overview.ts: week_overview,
-- period_overview, lift_history). Every figure they return is computed here, in SQL,
-- so the connector only formats what the database says. Read-only: no function in this
-- file writes anything.
--
-- Rules they share:
--   - Missing is not zero: a section with nothing in it is null (the connector says
--     "no entries"), never a 0 average or an empty total.
--   - A week is the weekly email's: the 7 logical days ending on a day (gather() in
--     lib/email/weekly.ts), and the previous week is the 7 days before it.
--   - Lifts come from workout_log (Liftoff imports). A set's estimated 1RM is the Lifts
--     tab's (e1rm() in lib/liftoff.ts): weight × (1 + reps / 30), to one decimal, for sets
--     with weight and reps above 0. A lift with no such set anywhere in its history is
--     bodyweight work, compared by the most reps in a set instead, as the Lifts tab does.
--     Exercises are one lift by name, ignoring case and outer spaces.
--   - One weight per day: a day with two live weigh-ins (left by the old Undo, before
--     20261130150000_undo_weight_day) counts once, with its latest entry.
--   - Never read here: journals (notes are read only with kind 'weight'), future letters,
--     or any Finances table. Spending is the spending table only.

-- A set's estimated 1RM: weight × (1 + reps / 30), to one decimal, exactly as the Lifts tab's
-- e1rm() in lib/liftoff.ts works it: the same double-precision steps and Math.round's
-- half-up rounding (floor(x * 10 + 0.5) / 10), so the two never differ by a tenth
-- (67.5 × 1 = 69.8, 55.5 × 19 = 90.6). Null without weight and reps above 0.
create function public.connector_e1rm(p_weight numeric, p_reps int)
returns numeric
language sql
immutable
security invoker
set search_path = ''
as $$
  select case when p_weight > 0 and p_reps > 0
              then (floor(p_weight::float8 * (1 + p_reps / 30.0::float8) * 10 + 0.5) / 10)::numeric end
$$;

-- The weigh-ins from p_from to p_to, one per day (the latest entry of a day).
create function public.connector_daily_weights(p_from date, p_to date)
returns table (logical_date date, weight_lb numeric, note text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (w.logical_date) w.logical_date, w.weight_lb::numeric, w.note
  from public.weights w
  where w.deleted_at is null and w.logical_date between p_from and p_to
  order by w.logical_date, w.created_at desc, w.id
$$;

-- Each lift trained from p_from to p_to: its best set and estimated 1RM there.
-- The best set is the one with the highest 1RM (heavier, then more reps, then earlier,
-- on a tie); for bodyweight work, the one with the most reps.
create function public.connector_lift_bests(p_from date, p_to date)
returns table (
  lift text, exercise text, bodyweight boolean, sessions int, sets int,
  best_weight numeric, best_reps int, e1rm numeric, max_reps int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with s as (
    select lower(btrim(w.exercise)) as lift, w.exercise, w.started, w.logical_date, w.set_order, w.weight, w.reps,
           public.connector_e1rm(w.weight, w.reps) as e1rm
    from public.workout_log w
    where w.deleted_at is null and w.logical_date between p_from and p_to
  ),
  weighted as (
    select distinct lower(btrim(w.exercise)) as lift
    from public.workout_log w
    where w.deleted_at is null and w.weight > 0 and w.reps > 0
  )
  select s.lift,
         (array_agg(btrim(s.exercise) order by s.logical_date desc, s.started desc, s.set_order desc))[1],
         x.lift is null,
         count(distinct s.started)::int,
         count(*)::int,
         (array_agg(s.weight order by case when x.lift is null then s.reps end desc nulls last, s.e1rm desc nulls last,
                    s.weight desc nulls last, s.reps desc nulls last, s.logical_date, s.started, s.set_order))[1],
         (array_agg(s.reps order by case when x.lift is null then s.reps end desc nulls last, s.e1rm desc nulls last,
                    s.weight desc nulls last, s.reps desc nulls last, s.logical_date, s.started, s.set_order))[1],
         max(s.e1rm),
         max(s.reps)
  from s
  left join weighted x on x.lift = s.lift
  group by s.lift, x.lift
$$;

-- One window's figures (p_from to p_to, both included). Each section is null when the
-- window has nothing for it.
create function public.connector_week(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'days', p_to - p_from + 1,
    'weight', (
      select case when count(*) > 0 then jsonb_build_object(
        'entries', count(*), 'avg_lb', round(avg(w.weight_lb), 1), 'low_lb', min(w.weight_lb), 'high_lb', max(w.weight_lb)) end
      from public.connector_daily_weights(p_from, p_to) w
    ),
    'nutrition', (
      select case when count(*) > 0 then jsonb_build_object(
        'days_logged', count(*),
        'avg_calories', round(avg(d.calories)),
        'avg_protein_g', round(avg(d.protein_g), 1),
        'entries', sum(d.entries),
        'estimates', (select count(*) from public.food_log f
                      where f.deleted_at is null and f.is_estimate and f.logical_date between p_from and p_to),
        -- The owner's saved targets on the logged days: each pair, with how many days had it, latest first.
        'targets', (select jsonb_agg(jsonb_build_object('calories', t.calorie_target, 'protein_g', t.protein_target_g, 'days', t.n)
                                     order by t.last desc)
                    from (select dt.calorie_target, dt.protein_target_g, count(*) as n, max(dt.logical_date) as last
                          from public.daily_totals dt
                          where dt.logical_date between p_from and p_to and dt.entries > 0
                          group by 1, 2) t)) end
      from public.daily_totals d
      where d.logical_date between p_from and p_to and d.entries > 0
    ),
    'gym', (
      select case when count(*) > 0 then jsonb_build_object(
        'workouts', count(distinct g.started), 'days_trained', count(distinct g.logical_date), 'sets', count(*)) end
      from public.workout_log g
      where g.deleted_at is null and g.logical_date between p_from and p_to
    ),
    'applications_sent', (
      select jsonb_agg(jsonb_build_object('company', a.company, 'position', a.position, 'date', a.applied_date)
                       order by a.applied_date, a.created_at)
      from public.applications a
      where a.deleted_at is null and a.applied_date between p_from and p_to
    ),
    'applications_sent_count', (
      select count(*) from public.applications a
      where a.deleted_at is null and a.applied_date between p_from and p_to
    ),
    -- Status edits logged in the window (by the 4am day in the owner's timezone), on
    -- applications still live. Undone edits, and the undo and redo rows themselves, are left out.
    'status_changes', (
      select jsonb_agg(jsonb_build_object('company', ap.company, 'position', ap.position,
                                          'from', ac.before->>'status', 'to', ac.after->>'status',
                                          'date', (ac.created_at at time zone st.timezone - interval '4 hours')::date)
                       order by ac.created_at)
      from public.actions ac
      join public.applications ap on ap.id = ac.row_id and ap.deleted_at is null
      cross join public.settings st
      where st.id = 1 and ac.table_name = 'applications' and ac.undone_at is null and ac.reverts is null
        and ac.before is not null and ac.after is not null
        and ac.before->>'status' is distinct from ac.after->>'status'
        and (ac.created_at at time zone st.timezone - interval '4 hours')::date between p_from and p_to
    ),
    'callbacks', (
      select jsonb_agg(jsonb_build_object('company', c.company, 'kind', c.kind, 'date', c.logical_date, 'outcome', c.outcome)
                       order by c.logical_date, c.created_at)
      from public.callbacks c
      where c.deleted_at is null and c.logical_date between p_from and p_to
    ),
    'leetcode', (
      select case when count(*) > 0 then jsonb_build_object(
        'attempts', (select n from public.leetcode_counts(p_from, p_to) where dimension = 'attempts'),
        'problems', (select n from public.leetcode_counts(p_from, p_to) where dimension = 'problems'),
        'days', (select n from public.leetcode_counts(p_from, p_to) where dimension = 'days'),
        'results', (select jsonb_object_agg(k.key, k.n) from public.leetcode_counts(p_from, p_to) k where k.dimension = 'result'),
        'list', jsonb_agg(jsonb_build_object('title', l.title, 'result', l.result, 'difficulty', l.difficulty, 'date', l.logical_date)
                          order by l.logical_date, l.created_at)) end
      from public.leetcode_log l
      where l.deleted_at is null and l.logical_date between p_from and p_to
    ),
    'spending', (
      select case when count(*) > 0 then jsonb_build_object(
        'total', sum(sp.amount),
        'entries', count(*),
        'by_category', (select jsonb_agg(jsonb_build_object('category', c.category, 'amount', c.amount) order by c.amount desc, c.category)
                        from (select x.category, sum(x.amount) as amount from public.spending x
                              where x.deleted_at is null and x.logical_date between p_from and p_to
                              group by x.category) c)) end
      from public.spending sp
      where sp.deleted_at is null and sp.logical_date between p_from and p_to
    )
  )
$$;

-- week_overview: the week ending p_end and the week before it, side by side, with the
-- changes between them worked out here, each lift against last week, and what's open now
-- (as of p_today, the owner's logical today, whichever week is asked for).
create function public.connector_week_overview(p_end date, p_today date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with w as (
    select avg(x.weight_lb) filter (where x.logical_date between p_end - 6 and p_end) as cur,
           avg(x.weight_lb) filter (where x.logical_date between p_end - 13 and p_end - 7) as prev
    from public.connector_daily_weights(p_end - 13, p_end) x
  ),
  f as (
    select avg(d.calories) filter (where d.logical_date between p_end - 6 and p_end) as cal_cur,
           avg(d.calories) filter (where d.logical_date between p_end - 13 and p_end - 7) as cal_prev,
           avg(d.protein_g) filter (where d.logical_date between p_end - 6 and p_end) as pro_cur,
           avg(d.protein_g) filter (where d.logical_date between p_end - 13 and p_end - 7) as pro_prev
    from public.daily_totals d
    where d.logical_date between p_end - 13 and p_end and d.entries > 0
  ),
  lifts as (
    select coalesce(c.exercise, p.exercise) as exercise,
           coalesce(c.bodyweight, p.bodyweight) as bodyweight,
           case when c.lift is not null then jsonb_build_object('best_weight', c.best_weight, 'best_reps', c.best_reps, 'e1rm', c.e1rm,
                                                                'max_reps', c.max_reps, 'sets', c.sets, 'sessions', c.sessions) end as this_week,
           case when p.lift is not null then jsonb_build_object('best_weight', p.best_weight, 'best_reps', p.best_reps, 'e1rm', p.e1rm,
                                                                'max_reps', p.max_reps, 'sets', p.sets, 'sessions', p.sessions) end as previous_week,
           case when coalesce(c.bodyweight, p.bodyweight) then c.max_reps - p.max_reps else c.e1rm - p.e1rm end as change
    from public.connector_lift_bests(p_end - 6, p_end) c
    full join public.connector_lift_bests(p_end - 13, p_end - 7) p on p.lift = c.lift
  )
  select jsonb_build_object(
    'this_week', public.connector_week(p_end - 6, p_end),
    'previous_week', public.connector_week(p_end - 13, p_end - 7),
    'change', jsonb_build_object(
      'weight_avg_lb', (select round(w.cur - w.prev, 1) from w),
      'avg_calories', (select round(f.cal_cur - f.cal_prev) from f),
      'avg_protein_g', (select round(f.pro_cur - f.pro_prev, 1) from f)),
    'lifts', (select jsonb_agg(jsonb_build_object('exercise', l.exercise, 'bodyweight', l.bodyweight, 'this_week', l.this_week,
                                                  'previous_week', l.previous_week, 'change', l.change)
                               order by lower(l.exercise))
              from lifts l),
    -- What's open now (not by week): the to-apply list, and open reminders due today through 7 days on.
    'to_apply', (select count(*) from public.open_application_reminders),
    'reminders_coming_up', (
      select jsonb_agg(jsonb_build_object('body', r.body, 'due', r.due_date) order by r.due_date, r.created_at)
      from public.reminders r
      where r.deleted_at is null and r.done_at is null and r.due_date between p_today and p_today + 7
        -- A long-term reminder stays hidden until its show-from day, as on the banner (open_reminders).
        and (r.surface_date is null or r.surface_date <= p_today)
    )
  )
$$;

-- period_overview: one row per week (7-day blocks from p_from; the last may be shorter)
-- or, with p_monthly, per calendar month (the first and last cut to the period). Each
-- row has its own day count, so "5 of 7 days" is the database's, and a block with
-- nothing has nulls, not zeros. top_lifts: the p_top lifts trained in the most sessions
-- over the whole period, whose best 1RM (or most reps) each row gives.
create function public.connector_period(p_from date, p_to date, p_monthly boolean, p_top int default 5)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select greatest(gs::date, p_from) as b_from,
           least(case when p_monthly then (gs + interval '1 month' - interval '1 day')::date else gs::date + 6 end, p_to) as b_to
    from generate_series(case when p_monthly then date_trunc('month', p_from::timestamp) else p_from::timestamp end,
                         p_to::timestamp,
                         case when p_monthly then interval '1 month' else interval '7 days' end) gs
  ),
  top as (
    select t.lift, t.exercise, t.bodyweight, t.sessions
    from public.connector_lift_bests(p_from, p_to) t
    order by t.sessions desc, t.lift
    limit greatest(p_top, 0)
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'bucket', case when p_monthly then 'month' else 'week' end,
    'top_lifts', (select jsonb_agg(jsonb_build_object('exercise', t.exercise, 'bodyweight', t.bodyweight, 'sessions', t.sessions)
                                   order by t.sessions desc, t.lift) from top t),
    'rows', (
      select jsonb_agg(jsonb_build_object(
        'from', b.b_from, 'to', b.b_to, 'days', b.b_to - b.b_from + 1,
        'weight_days', wt.n, 'avg_weight_lb', wt.avg,
        'food_days', fd.n, 'avg_calories', fd.cal, 'avg_protein_g', fd.pro,
        'workouts', gy.n,
        'lifts', lf.lifts)
        order by b.b_from)
      from b
      cross join lateral (select count(*)::int as n, round(avg(x.weight_lb), 1) as avg
                          from public.connector_daily_weights(b.b_from, b.b_to) x) wt
      cross join lateral (select count(*)::int as n, round(avg(d.calories)) as cal, round(avg(d.protein_g), 1) as pro
                          from public.daily_totals d where d.logical_date between b.b_from and b.b_to and d.entries > 0) fd
      cross join lateral (select count(distinct x.started)::int as n from public.workout_log x
                          where x.deleted_at is null and x.logical_date between b.b_from and b.b_to) gy
      cross join lateral (select jsonb_agg(jsonb_build_object('exercise', t.exercise, 'bodyweight', t.bodyweight, 'e1rm', l.e1rm,
                                                              'max_reps', l.max_reps, 'best_weight', l.best_weight, 'best_reps', l.best_reps)
                                           order by t.sessions desc, t.lift) as lifts
                          from top t join public.connector_lift_bests(b.b_from, b.b_to) l on l.lift = t.lift) lf
    )
  )
$$;

-- lift_history: every session of one lift (by name, ignoring case), oldest first, a page
-- at a time: p_limit sessions after the session (p_after_date, p_after_started) the last
-- page ended on (null for the first page), so an import between pages can't repeat one, and
-- before_key / through_key let the connector refuse a page whose history changed behind it.
-- total and shown_before (how many come before this page) make "x of y" the database's.
-- With no session under that name, candidates lists names that contain it.
create function public.connector_lift_sessions(
  p_exercise text, p_from date, p_to date, p_after_date date, p_after_started text, p_limit int
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with k as (select lower(btrim(p_exercise)) as k),
  bw as (
    select not exists (select 1 from public.workout_log w, k
                       where w.deleted_at is null and lower(btrim(w.exercise)) = k.k and w.weight > 0 and w.reps > 0) as v
  ),
  s as (
    select w.*, public.connector_e1rm(w.weight, w.reps) as e1rm
    from public.workout_log w, k
    where w.deleted_at is null and lower(btrim(w.exercise)) = k.k
      and w.logical_date between coalesce(p_from, '-infinity'::date) and coalesce(p_to, 'infinity'::date)
  ),
  sess as (
    select s.started, min(s.logical_date) as date, min(s.workout_name) as workout, count(*)::int as sets,
           max(s.e1rm) as e1rm, max(s.reps) as max_reps,
           (array_agg(s.weight order by case when bw.v then s.reps end desc nulls last, s.e1rm desc nulls last,
                      s.weight desc nulls last, s.reps desc nulls last, s.set_order))[1] as best_weight,
           (array_agg(s.reps order by case when bw.v then s.reps end desc nulls last, s.e1rm desc nulls last,
                      s.weight desc nulls last, s.reps desc nulls last, s.set_order))[1] as best_reps,
           jsonb_agg(jsonb_build_object('weight', s.weight, 'reps', s.reps, 'seconds', s.seconds, 'distance', s.distance, 'rpe', s.rpe)
                     order by s.set_order) as set_list
    from s cross join bw
    group by s.started, bw.v
  ),
  after as (
    select * from sess
    where p_after_date is null or (sess.date, sess.started) > (p_after_date, p_after_started)
  ),
  page as (select * from after order by date, started limit greatest(p_limit, 0)),
  tail as (select page.date, page.started from page order by page.date desc, page.started desc limit 1)
  select jsonb_build_object(
    'exercise', (select btrim(w.exercise) from public.workout_log w, k where w.deleted_at is null and lower(btrim(w.exercise)) = k.k
                 order by w.logical_date desc, w.started desc, w.set_order desc limit 1),
    'bodyweight', (select v from bw),
    'total', (select count(*) from sess),
    'shown_before', (select count(*) from sess) - (select count(*) from after),
    -- Fingerprints of every session up to a point, in order: up to the cursor passed in
    -- (before_key), and up to the last session of this page (through_key, which the next
    -- page's token carries). Any session added, removed or moved behind the cursor changes
    -- it, so the connector can tell the caller to start again instead of missing one.
    'before_key', (select md5(string_agg(x.date::text || '|' || x.started, E'\n' order by x.date, x.started))
                   from sess x where p_after_date is not null and (x.date, x.started) <= (p_after_date, p_after_started)),
    'through_key', (select md5(string_agg(x.date::text || '|' || x.started, E'\n' order by x.date, x.started))
                    from sess x, tail t where (x.date, x.started) <= (t.date, t.started)),
    'sessions', (select jsonb_agg(jsonb_build_object('date', p.date, 'started', p.started, 'workout', p.workout, 'sets', p.sets,
                                                     'best_weight', p.best_weight, 'best_reps', p.best_reps, 'e1rm', p.e1rm,
                                                     'max_reps', p.max_reps, 'set_list', p.set_list)
                                  order by p.date, p.started)
                 from page p),
    'candidates', (select jsonb_agg(n.exercise order by n.exercise)
                   from (select distinct on (lower(btrim(w.exercise))) btrim(w.exercise) as exercise
                         from public.workout_log w, k
                         where w.deleted_at is null and strpos(lower(w.exercise), k.k) > 0 and lower(btrim(w.exercise)) <> k.k
                         order by lower(btrim(w.exercise)), w.logical_date desc, w.started desc, w.set_order desc) n)
  )
$$;

-- period_overview's owner's words, verbatim, in one value (so no row cap can cut them):
-- the weight log's notes (notes.kind = 'weight' only: the same table holds journals), the
-- notes on weigh-ins, and the breaks marked on the weight chart that overlap the period.
create function public.connector_period_words(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'weight_notes', (
      select jsonb_agg(jsonb_build_object('date', x.date, 'text', x.text, 'weight_lb', x.weight_lb) order by x.date, x.k, x.created_at)
      from (
        select n.logical_date as date, n.body as text, null::numeric as weight_lb, 0 as k, n.created_at
        from public.notes n
        where n.kind = 'weight' and n.deleted_at is null and n.logical_date between p_from and p_to
        union all
        select w.logical_date, w.note, w.weight_lb::numeric, 1, w.created_at
        from public.weights w
        where w.deleted_at is null and w.logical_date between p_from and p_to and nullif(btrim(w.note), '') is not null
      ) x
    ),
    'breaks', (
      select jsonb_agg(jsonb_build_object('label', b.label, 'start', b.start_date, 'end', b.end_date) order by b.start_date, b.created_at)
      from public.breaks b
      where b.deleted_at is null and b.start_date <= p_to and (b.end_date is null or b.end_date >= p_from)
    )
  )
$$;

-- ---- Access ----------------------------------------------------------------------

revoke execute on function
  public.connector_e1rm(numeric, int),
  public.connector_daily_weights(date, date),
  public.connector_lift_bests(date, date),
  public.connector_week(date, date),
  public.connector_week_overview(date, date),
  public.connector_period(date, date, boolean, int),
  public.connector_period_words(date, date),
  public.connector_lift_sessions(text, date, date, date, text, int)
from public, anon;

grant execute on function
  public.connector_e1rm(numeric, int),
  public.connector_daily_weights(date, date),
  public.connector_lift_bests(date, date),
  public.connector_week(date, date),
  public.connector_week_overview(date, date),
  public.connector_period(date, date, boolean, int),
  public.connector_period_words(date, date),
  public.connector_lift_sessions(text, date, date, date, text, int)
to authenticated;
