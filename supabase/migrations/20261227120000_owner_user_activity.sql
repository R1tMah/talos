-- Settings > Talos > People: how many live entries each account has in each tracker, and when
-- the latest was added, so the owner can tell whether beta users use TALOS. Counts and dates
-- only: no text column is read into the result, so it can't carry anything anyone wrote.
-- Private (encrypted) journal and Season rows count like readable ones.
--
-- A new function only: no RLS, shared-function, cron, backfill, provisioning or constraint
-- change. Security definer, to read every user's rows: it refuses anyone but the owner, and
-- every branch filters by p_user_id (null for every account, which the People list uses).
--
-- "Latest" is max(created_at): when the entry reached TALOS, which is what "still using it"
-- means (an entry back-dated to last month still shows activity today). Lifts counts workouts,
-- not sets, since one Liftoff paste saves dozens of sets.

create function public.owner_user_activity(p_user_id uuid default null)
returns table (user_id uuid, tracker text, entries bigint, last_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'only the owner can see account activity' using errcode = '42501';
  end if;
  return query
  select t.user_id, t.tracker, t.entries, t.last_at from (
    select w.user_id, 'weight' as tracker, count(*) as entries, max(w.created_at) as last_at
    from public.weights w where w.deleted_at is null and (p_user_id is null or w.user_id = p_user_id) group by w.user_id
    union all
    select l.user_id, 'lifts', count(distinct (l.logical_date, l.started)), max(l.created_at)
    from public.workout_log l where l.deleted_at is null and (p_user_id is null or l.user_id = p_user_id) group by l.user_id
    union all
    select f.user_id, 'nutrition', count(*), max(f.created_at)
    from public.food_log f where f.deleted_at is null and (p_user_id is null or f.user_id = p_user_id) group by f.user_id
    union all
    select r.user_id, 'runs', count(*), max(r.created_at)
    from public.runs r where r.deleted_at is null and (p_user_id is null or r.user_id = p_user_id) group by r.user_id
    union all
    select a.user_id, 'applications', count(*), max(a.created_at)
    from public.applications a where a.deleted_at is null and (p_user_id is null or a.user_id = p_user_id) group by a.user_id
    union all
    select c.user_id, 'callbacks', count(*), max(c.created_at)
    from public.callbacks c where c.deleted_at is null and (p_user_id is null or c.user_id = p_user_id) group by c.user_id
    union all
    select p.user_id, 'prep', count(*), max(p.created_at)
    from public.prep_entries p where p.deleted_at is null and (p_user_id is null or p.user_id = p_user_id) group by p.user_id
    union all
    select c.user_id, 'contacts', count(*), max(c.created_at)
    from public.contacts c where c.deleted_at is null and (p_user_id is null or c.user_id = p_user_id) group by c.user_id
    union all
    select l.user_id, 'leetcode', count(*), max(l.created_at)
    from public.leetcode_log l where l.deleted_at is null and (p_user_id is null or l.user_id = p_user_id) group by l.user_id
    union all
    select m.user_id, 'behavioral', count(*), max(m.created_at)
    from public.mock_sessions m where m.deleted_at is null and (p_user_id is null or m.user_id = p_user_id) group by m.user_id
    union all
    select d.user_id, 'resume', count(*), max(d.created_at)
    from public.documents d where d.deleted_at is null and (p_user_id is null or d.user_id = p_user_id) group by d.user_id
    union all
    -- Journals are every journal kind of note, built-in or custom; the mock summaries and Talos
    -- ideas are notes too but trackers of their own. 'weight' notes are a retired kind.
    select n.user_id,
      case when n.kind in ('personal', 'journal', 'content', 'custom') then 'journals' else n.kind end,
      count(*), max(n.created_at)
    from public.notes n
    where n.deleted_at is null and n.kind in ('personal', 'journal', 'content', 'custom', 'sysdesign', 'aiassisted', 'talos')
      and (p_user_id is null or n.user_id = p_user_id)
    group by n.user_id, case when n.kind in ('personal', 'journal', 'content', 'custom') then 'journals' else n.kind end
    union all
    select e.user_id, 'experiences', count(*), max(e.created_at)
    from public.life_experiences e where e.deleted_at is null and (p_user_id is null or e.user_id = p_user_id) group by e.user_id
    union all
    select c.user_id, 'learning', count(*), max(c.created_at)
    from public.curriculums c where c.deleted_at is null and (p_user_id is null or c.user_id = p_user_id) group by c.user_id
    union all
    select s.user_id, 'seasons', count(*), max(s.created_at)
    from public.seasons s where s.deleted_at is null and (p_user_id is null or s.user_id = p_user_id) group by s.user_id
    union all
    select s.user_id, 'season_updates', count(*), max(s.created_at)
    from public.season_notes s where s.deleted_at is null and (p_user_id is null or s.user_id = p_user_id) group by s.user_id
    union all
    select r.user_id, 'reminders', count(*), max(r.created_at)
    from public.reminders r where r.deleted_at is null and (p_user_id is null or r.user_id = p_user_id) group by r.user_id
    union all
    -- Letters are deleted outright, never soft-deleted, so every row is live.
    select f.user_id, 'letters', count(*), max(f.created_at)
    from public.future_letters f where (p_user_id is null or f.user_id = p_user_id) group by f.user_id
    union all
    select s.user_id, 'spending', count(*), max(s.created_at)
    from public.spending s where s.deleted_at is null and (p_user_id is null or s.user_id = p_user_id) group by s.user_id
    union all
    select s.user_id, 'subscriptions', count(*), max(s.created_at)
    from public.subscriptions s where s.deleted_at is null and (p_user_id is null or s.user_id = p_user_id) group by s.user_id
  ) t
  order by t.user_id, t.tracker;
end;
$$;

revoke execute on function public.owner_user_activity(uuid) from public, anon;
grant execute on function public.owner_user_activity(uuid) to authenticated;
