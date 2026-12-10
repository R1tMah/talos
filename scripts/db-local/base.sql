-- The tables that existed before the first migration. They were made in the Supabase
-- dashboard, so no migration creates them. Rebuilt from the first generated types
-- (lib/database.types.ts at d08fc6b) and the names later migrations use. Defaults,
-- checks and indexes are best guesses where nothing records them: production may differ.

create table public.actions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tool text not null,
  table_name text not null,
  row_id uuid,
  before jsonb,
  after jsonb,
  undone_at timestamptz
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  company text not null,
  position text not null,
  applied_date date not null,
  status text not null,
  resume_name text
);

create table public.callbacks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  application_id uuid references public.applications(id),
  company text not null,
  kind text not null,
  logical_date date,
  outcome text,
  score text,
  debrief text
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  name text not null,
  aliases text[] not null default '{}'
);

create table public.foods (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  name text not null,
  aliases text[] not null default '{}',
  serving_amount numeric not null,
  serving_unit text not null,
  calories int not null,
  protein_g numeric not null,
  carbs_g numeric,
  fat_g numeric,
  source text not null default 'typed' check (source in ('typed', 'photo_estimate'))
);

create table public.food_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  logical_date date not null,
  description text not null,
  food_id uuid references public.foods(id),
  amount numeric,
  unit text,
  calories int not null,
  protein_g numeric not null,
  carbs_g numeric,
  fat_g numeric,
  source text not null check (source in ('typed', 'photo_estimate', 'saved_meal')),
  saved_meal_name text
);

create table public.lc_catalog (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title text not null,
  difficulty text not null,
  topic text not null,
  aliases text[] not null default '{}'
);

create table public.leetcode_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  logical_date date not null,
  catalog_id uuid references public.lc_catalog(id),
  title text not null,
  difficulty text,
  topic text,
  minutes int,
  result text,
  hints text,
  notes text,
  redo boolean not null default false,
  inferred boolean not null default false
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  logical_date date not null,
  kind text not null constraint notes_kind_check check (kind = any (array['content', 'journal'])),
  body text not null
);

create table public.phases (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  start_date date not null,
  end_date date,
  description text,
  calorie_target int,
  protein_target_g int
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  name text not null
);

create table public.plan_exercises (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  plan_id uuid not null references public.plans(id),
  exercise_id uuid not null references public.exercises(id),
  position int not null
);

create table public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  name text not null,
  aliases text[] not null default '{}'
);
create unique index saved_meals_name_unique on public.saved_meals (lower(name)) where deleted_at is null;

create table public.saved_meal_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  saved_meal_id uuid not null references public.saved_meals(id),
  food_id uuid not null references public.foods(id),
  servings numeric not null default 1
);

create table public.settings (
  id int primary key default 1,
  timezone text not null default 'America/New_York',
  calorie_target int not null default 2000,
  protein_target_g int not null default 150,
  rest_seconds int not null default 90,
  confidence_threshold numeric not null default 0.8,
  context_blurb text
);
insert into public.settings (id) values (1);

create table public.weights (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  logical_date date not null,
  weight_lb numeric not null,
  note text
);
-- Assumed: save_weight's "one weight per logical day" backed by an index.
create unique index weights_one_per_day on public.weights (logical_date) where deleted_at is null;

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  logical_date date not null,
  plan_id uuid references public.plans(id),
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null default 'active'
);

create table public.sets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  workout_id uuid not null references public.workouts(id),
  exercise_id uuid not null references public.exercises(id),
  set_number int not null,
  reps int not null,
  weight_lb numeric,
  variant text
);

create view public.weekly_weights with (security_invoker = true) as
  select date_trunc('week', logical_date)::date as week_start, avg(weight_lb) as avg_lb, count(*)::int as n
  from public.weights where deleted_at is null group by 1;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- The owner's login, which every existing row belongs to.
insert into auth.users (id, email) values ('440421a2-aa8b-4990-875e-f1433dd8be01', 'owner@example.com');
