// Checks multi-user data separation on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-user-isolation.mjs
//
// PGLITE_DIR is a folder where `npm i @electric-sql/pglite` was run. The script replays every
// migration before 20261211100000_user_ownership into PGlite, writes some rows as the owner,
// applies the rest, and then checks what the owner, a second user and the service key can
// see and do. Exits 1 if any check fails.
//
// Phase 9 (recruiting): the owner writes a row into every recruiting table through the app's
// functions, and a second user tries to read, update, delete and forge them; every unique index
// on a user's table must lead with user_id; one write per table must undo and redo.
//
// Phase 2 (20261211120000_service_scope, 20261211130000_no_owner_fallback): the server acts as
// a user by signing a JWT for them. With role authenticated (utils/supabase/userClient.ts) that
// is exactly a session, which `as(sub)` sets up. With role service_role and the user as sub
// (utils/supabase/serviceClientFor.ts), `as(sub, fn, "service_role")`. The bare service key,
// no user, is `as(null)`.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const OWNERSHIP = "20261211100000_user_ownership.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const OTHER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const DAY = "2026-12-01";

const db = await openLocalDb();
await applyMigrations(db, { to: OWNERSHIP });

// Runs fn in its own transaction, as a signed-in user (or as the service key when sub is
// null), committed, so the deferred category checks fire as they do in the app. With role
// service_role and a sub, it's the service role acting for that user.
async function as(sub, fn, role = sub ? "authenticated" : "service_role") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = [], role) => (await as(sub, (tx) => tx.query(sql, params), role)).rows[0];
// The SQLSTATE a statement fails with, at commit included, or null if it succeeds.
const fails = (sub, sql, params = [], role) => as(sub, (tx) => tx.query(sql, params), role).then(() => null, (e) => e.code ?? e.message);

const tables = (await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`))
  .rows.map((r) => r.relname);

// Rows each table shows this user; null where the role can't select it at all.
async function counts(sub) {
  const out = {};
  for (const t of tables) {
    try {
      out[t] = Number((await one(sub, `select count(*)::int as n from public.${t}`)).n);
    } catch {
      out[t] = null;
    }
  }
  return out;
}

// ---- The owner's data, written before the migration --------------------------------------
// Production fills the catalog with scripts/build-lc-catalog; one problem stands in for it here.
await db.query("insert into public.lc_catalog (title, difficulty, topic) values ('Two Sum', 'Easy', 'Arrays')");
const ownerWeight = (await one(OWNER, "select public.save_weight($1, 180.5) as r", [DAY])).r;
await one(OWNER, "select public.log_food($1, 'Oats', 300, 10) as r", [DAY]);
await one(OWNER, "select public.add_note('journal', $1, 'A day') as r", [DAY]);
await one(OWNER, "select public.log_spending($1, 12.5, 'Lunch', 'Groceries') as r", [DAY]);
await one(OWNER, "select public.add_spend_category('Rent') as r");
const before = await counts(OWNER);

await applyMigrations(db, { from: OWNERSHIP });
const results = [];
// Each check is a function: a statement that throws fails that check instead of the run.
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
// A row a later check needs; if reading it throws, that is a failure, and later checks see {}.
async function value(name, sub, sql, params = []) {
  try {
    return await one(sub, sql, params);
  } catch (e) {
    results.push({ id: `reading ${name}`, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
    return {};
  }
}

// ---- Owner: everything as before ----------------------------------------------------------
const owner = await counts(OWNER);
const changed = tables.filter((t) => owner[t] !== before[t]);
await check("owner sees every row they saw before", async () => [changed.length === 0, changed.map((t) => `${t}: ${before[t]} -> ${owner[t]}`).join(", ")]);
await check("owner had rows to see", async () => [Object.values(owner).reduce((a, n) => a + (n ?? 0), 0) > 50]);
await check("owner's own weight day still conflicts", async () => [(await one(OWNER, "select public.save_weight($1, 181) as r", [DAY])).r.status === "conflict"]);
await check("owner's unique day index still holds for the owner", async () => [(await fails(OWNER, "insert into public.weights (logical_date, weight_lb) values ($1, 181)", [DAY])) === "23505"]);
// Logged before rows had a user_id: its snapshot has none, and it still undoes.
const undone = (await value("undone", OWNER, "select public.undo_action($1) as r", [ownerWeight.action_id])).r ?? {};
await check("owner undoes an action logged before the migration", async () => [undone.status === "done", JSON.stringify(undone)]);
await check("owner redoes it", async () => [(await one(OWNER, "select public.undo_action($1) as r", [undone.redo_id])).r.status === "done"]);
await check("owner's settings row is still id 1", async () => [(await one(OWNER, "select id from public.settings")).id === 1]);
await check("owner's update_settings still saves", async () => [(await one(OWNER, `select public.update_settings('{"rest_seconds": 120}') as r`)).r.status === "saved"]);

// ---- Second user: sees nothing of the owner's, writes only their own ----------------------
await db.query("insert into auth.users (id, email) values ($1, 'second@example.com')", [OTHER]);
const other = await counts(OTHER);
// Rows a user can see that aren't theirs (their own provisioned rows don't count).
async function foreign(sub) {
  const out = {};
  for (const t of tables.filter((x) => x !== "lc_catalog")) {
    try {
      out[t] = Number((await one(sub, `select count(*) filter (where user_id is distinct from $1)::int as n from public.${t}`, [sub])).n);
    } catch {
      out[t] = null;
    }
  }
  return out;
}
const otherForeign = await foreign(OTHER);
const leaked = Object.keys(otherForeign).filter((t) => otherForeign[t] !== null && otherForeign[t] !== 0);
await check("second user sees none of the owner's rows", async () => [leaked.length === 0, leaked.map((t) => `${t}: ${otherForeign[t]}`).join(", ")]);
await check("second user reads the shared catalog", async () => [other.lc_catalog > 0 && other.lc_catalog === owner.lc_catalog]);
const unreadable = tables.filter((t) => other[t] === null);
await check("second user is refused the same tables as the owner", async () => [unreadable.every((t) => owner[t] === null), unreadable.join(", ")]);

await check("second user's settings row was made for them on sign-up, so a second one is refused", async () => [(await fails(OTHER, "insert into public.settings default values")) === "23505"]);
await check("second user's settings row is theirs, id 1", async () => [(({ n, id, mine }) => n === 1 && id === 1 && mine)(
    await one(OTHER, "select count(*)::int as n, min(id) as id, bool_and(user_id = $1) as mine from public.settings", [OTHER]))]);
await check("owner still has one settings row", async () => [(await one(OWNER, "select count(*)::int as n from public.settings")).n === 1]);

const w = (await value("w", OTHER, "select public.save_weight($1, 140) as r", [DAY])).r ?? {};
await check("second user logs a weigh-in on a day the owner has one", async () => [w.status === "saved", JSON.stringify(w)]);
await check("the weigh-in is the second user's", async () => [w.row?.user_id === OTHER]);
await check("the day index is per user (direct insert on another of the owner's days)", async () => [(await fails(OWNER, "insert into public.weights (logical_date, weight_lb) values ('2026-12-02', 1)")) === null
  && (await fails(OTHER, "insert into public.weights (logical_date, weight_lb) values ('2026-12-02', 2)")) === null]);
await check("second user logs food", async () => [(await one(OTHER, "select public.log_food($1, 'Rice', 200, 4) as r", [DAY])).r.status === "saved"]);
await check("second user's food day stored targets from their own settings", async () => [(await one(OTHER, "select count(*)::int as n, bool_and(user_id = $1) as mine from public.daily_targets", [OTHER])).mine === true]);
await check("second user adds a note", async () => [(await one(OTHER, "select public.add_note('journal', $1, 'Mine') as r", [DAY])).r.status === "saved"]);

// Categories are per user: the owner's don't count for them, and the same name is free.
await check("second user can't spend in a category only the owner has", async () => [(await fails(OTHER, "select public.log_spending($1, 3, 'Bus', 'Rent')", [DAY])) === "23514"]);
await check("second user adds a category the owner also has", async () => [(await one(OTHER, "select public.add_spend_category('Rent') as r")).r.status === "saved"]);
await check("second user spends in their own category", async () => [(await fails(OTHER, "select public.log_spending($1, 900, 'December', 'Rent')", [DAY])) === null]);
await check("the owner's own Rent category is untouched", async () => [(await one(OWNER, "select count(*)::int as n from public.spend_categories where name = 'Rent'")).n === 1]);

// Writes to the owner's rows: refused or invisible.
const ownerWeightId = ownerWeight.row.id;
await check("second user can't undo the owner's action", async () => [(await one(OTHER, "select public.undo_action($1) as r", [ownerWeight.action_id])).r.status === "not_found"]);
await check("second user's plain undo takes their own last action", async () => [(await one(OTHER, "select public.undo_action() as r")).r.action?.user_id === OTHER]);
await check("second user's update of the owner's weight touches nothing", async () => [(await one(OTHER, "with u as (update public.weights set weight_lb = 1 where id = $1 returning 1) select count(*)::int as n from u", [ownerWeightId])).n === 0]);
await check("second user's soft delete of the owner's weight touches nothing", async () => [(await one(OTHER, "with u as (update public.weights set deleted_at = now() where id = $1 returning 1) select count(*)::int as n from u", [ownerWeightId])).n === 0]);
await check("update_weight on the owner's weight is not_found", async () => [(await one(OTHER, "select public.update_weight($1, $2, 1, null) as r", [ownerWeightId, DAY])).r.status === "not_found"]);
await check("delete_weight on the owner's weight is not_found", async () => [(await one(OTHER, "select public.delete_weight($1) as r", [ownerWeightId])).r.status === "not_found"]);
await check("second user can't write a row as the owner", async () => [(await fails(OTHER, "insert into public.weights (user_id, logical_date, weight_lb) values ($1, '2026-12-03', 1)", [OWNER])) === "42501"]);
await check("second user can't hand their row to the owner", async () => [(await fails(OTHER, "update public.weights set user_id = $1 where logical_date = $2", [OWNER, DAY])) === "42501"]);
const ownerAfter = await value("ownerAfter", OWNER, "select weight_lb::text as lb, deleted_at from public.weights where id = $1", [ownerWeightId]);
await check("the owner's weight is unchanged", async () => [ownerAfter.lb === "180.5" && ownerAfter.deleted_at === null, JSON.stringify(ownerAfter)]);
await check("the owner's actions are all still theirs and live", async () => [(await one(OWNER, "select count(*) filter (where user_id <> $1)::int as n from public.actions", [OWNER])).n === 0]);
await check("the owner still sees no row of the second user's", async () => [(await one(OWNER, "select count(*)::int as n from public.weights where user_id <> $1", [OWNER])).n === 0]);

// ---- Phase 2: no owner fallback --------------------------------------------------------------
await check("a service-key insert with no user fails instead of landing as the owner", async () => [(await fails(null, "insert into public.weights (logical_date, weight_lb) values ('2026-12-05', 179)")) === "23502"]);
await check("a service-key RPC with no user writes nothing", async () => {
  const code = await fails(null, "select public.save_weight('2026-12-06', 179)");
  const n = (await one(OWNER, "select count(*)::int as n from public.weights where logical_date = '2026-12-06'")).n;
  return [code !== null && n === 0, `code ${code}, owner rows ${n}`];
});
await check("default_user_id() is only the signed-in user", async () => [(await one(null, "select public.default_user_id() as u")).u === null
  && (await one(OTHER, "select public.default_user_id() as u")).u === OTHER]);

// ---- Phase 2: service paths acting as the second user ----------------------------------------
// What the connector, the extension and the crons now do: act as the user (userClient), or as
// the service role on their behalf (serviceClientFor).
for (const [label, role] of [["as the second user", "authenticated"], ["service role for the second user", "service_role"]]) {
  await check(`${label}: an insert with no user_id lands as them`, async () => {
    const r = await one(OTHER, "insert into public.weights (logical_date, weight_lb) values ($1, 141) returning user_id", [role === "authenticated" ? "2026-12-07" : "2026-12-08"], role);
    return [r.user_id === OTHER, r.user_id];
  });
}
await one(OWNER, "select public.save_weight('2026-12-09', 182) as r");
await check("userClient: save_weight on a day the owner has one saves for the second user", async () => {
  const r = (await one(OTHER, "select public.save_weight('2026-12-09', 139) as r")).r;
  return [r.status === "saved" && r.row.user_id === OTHER, JSON.stringify(r)];
});
// The owner's list runs longer, so numbering from it would show.
for (const name of ["Gifts", "Pets", "Fees", "Taxes", "Charity"]) await one(OWNER, "select public.add_spend_category($1)", [name]);
await check("userClient: add_spend_category numbers from the second user's own list", async () => {
  const r = (await one(OTHER, "select public.add_spend_category('Travel') as r")).r;
  const max = (await one(OTHER, "select max(position) as p from public.spend_categories where deleted_at is null and name <> 'Travel'")).p;
  const ownerMax = (await one(OWNER, "select max(position) as p from public.spend_categories where deleted_at is null")).p;
  return [r.status === "saved" && r.row.user_id === OTHER && r.row.position === max + 1 && ownerMax > max + 1, JSON.stringify({ r, max, ownerMax })];
});
await check("userClient: add_spend_category's name check is the second user's own list", async () => {
  const r = (await one(OTHER, "select public.add_spend_category('Pets') as r")).r;
  return [r.status === "saved" && r.row.user_id === OTHER, JSON.stringify(r)];
});
await check("userClient: connector_week shows none of the owner's week", async () => {
  const week = (await one(OTHER, "select public.connector_week('2026-11-28', '2026-12-10') as w")).w;
  const w = JSON.stringify(week);
  const owners = ["180.5", "181", "182", "Oats", "A day", "Lunch"].filter((x) => w.includes(x));
  // The second user's own weigh-ins are all there, and nothing more.
  const theirs = (await one(OTHER, "select count(*)::int as n from public.weights where deleted_at is null and logical_date between '2026-11-28' and '2026-12-10'")).n;
  return [owners.length === 0 && week.weight?.entries === theirs && theirs > 0, owners.length ? `${owners.join(", ")} in ${w}` : w.slice(0, 200)];
});
await check("userClient: undo_action() takes the second user's last action, never the owner's", async () => {
  const before = (await one(OWNER, "select count(*)::int as n from public.actions where undone_at is not null")).n;
  const r = (await one(OTHER, "select public.undo_action() as r")).r;
  const after = (await one(OWNER, "select count(*)::int as n from public.actions where undone_at is not null")).n;
  return [r.status === "done" && r.action?.user_id === OTHER && before === after, JSON.stringify(r).slice(0, 200)];
});
// The service role skips RLS, so here only undo_action's own user filter keeps it to them.
await one(OWNER, "select public.add_note('journal', $1, 'Owner, last of all') as r", [DAY]);
await check("service role for the second user: undo_action() takes only their actions", async () => {
  const r = (await one(OTHER, "select public.undo_action() as r", [], "service_role")).r;
  const ownerNote = (await one(OWNER, "select deleted_at from public.notes where body = 'Owner, last of all'"));
  return [r.status === "done" && r.action?.user_id === OTHER && ownerNote.deleted_at === null, JSON.stringify(r).slice(0, 200)];
});
await check("userClient: extension_undo refuses the owner's action", async () => {
  const r = (await one(OTHER, "select public.extension_undo($1) as r", [ownerWeight.action_id])).r;
  return [r.status !== "done" && r.status !== "saved", JSON.stringify(r)];
});
await check("userClient: the connector's own read of actions sees none of the owner's", async () => [(await one(OTHER, "select count(*)::int as n from public.actions where user_id <> $1", [OTHER])).n === 0]);
await check("the extension's token lookup can read each token's user", async () => {
  await one(OTHER, "select public.create_extension_token('test') as r");
  const rows = (await as(null, (tx) => tx.query("select id, user_id, token_hash, revoked_at from public.extension_tokens where revoked_at is null"))).rows;
  return [rows.some((r) => r.user_id === OTHER), JSON.stringify(rows.map((r) => r.user_id))];
});

// ---- Phase 2: the database's own crons ------------------------------------------------------
await one(OWNER, "insert into public.checking_balances (logical_date, balance) values ($1, 1000)", [DAY]);
await one(OTHER, "insert into public.checking_balances (logical_date, balance) values ($1, 50)", [DAY]);
await db.query("select public.finance_snapshot()");
await check("finance_snapshot (no user) writes one snapshot per user, each their own", async () => {
  const rows = (await db.query("select user_id, total::float as total from public.net_worth_snapshots order by total")).rows;
  return [rows.length === 2 && rows[0].user_id === OTHER && rows[0].total === 50 && rows[1].user_id === OWNER && rows[1].total === 1000, JSON.stringify(rows)];
});
await check("finance_snapshot: one user's failure doesn't stop the others", async () => {
  await db.query("delete from public.net_worth_snapshots");
  await db.query("delete from public.settings where user_id = $1", [OTHER]);
  await db.query("select public.finance_snapshot()");
  const rows = (await db.query("select user_id from public.net_worth_snapshots")).rows;
  await db.query("insert into public.settings (user_id) values ($1)", [OTHER]);
  return [rows.length === 1 && rows[0].user_id === OWNER, JSON.stringify(rows)];
});
// The Friday work-journal reminder is a recurring rule now (20261227160100); made daily here so the
// hourly job has something due whatever day this runs.
const job = (await db.query("select command from cron.job where jobname = 'recurring-reminders'")).rows[0];
await check("the recurring-reminders job adds the owner's reminder with no user signed in", async () => {
  await db.query("update public.recurring_reminders set repeats = 'daily', weekdays = null, start_date = '2000-01-01', saved_on = '2000-01-01' where body = 'Update your work journal'");
  await db.query(job.command);
  const r = (await db.query("select user_id from public.reminders where body = 'Update your work journal'")).rows;
  const a = (await db.query("select user_id from public.actions where tool = 'schedule'")).rows;
  return [r.length === 1 && r[0].user_id === OWNER && a.length === 1 && a[0].user_id === OWNER, job.command];
});

// ---- Phase 2: a brand-new user gets their rows, exactly once --------------------------------
const NEW = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const SINGLE = ["settings", "push_settings", "inbox_scan", "weekly_email", "mock_settings", "home_cards", "about_edits"];
const LISTS = { spend_categories: 8, application_statuses: 8, application_status_stages: 3, experience_categories: 10, exercises: 17, plans: 3, plan_exercises: 17, watch_sources: 0, eod_questions: 2 };
const mine = async () => {
  const out = {};
  for (const t of [...SINGLE, ...Object.keys(LISTS)]) out[t] = Number((await one(NEW, `select count(*)::int as n from public.${t}`)).n);
  return out;
};
await db.query("insert into auth.users (id, email) values ($1, 'new@example.com')", [NEW]);
const fresh = await mine();
await check("a new user gets each one-row table once", async () => [SINGLE.every((t) => fresh[t] === 1), JSON.stringify(fresh)]);
await check("a new user gets the starting lists the migrations seeded", async () => [Object.entries(LISTS).every(([t, n]) => fresh[t] === n), JSON.stringify(fresh)]);
await check("the new user's lists match the owner's seeded names", async () => {
  const names = async (sub) => (await one(sub, "select string_agg(name, ',' order by position) as s from public.spend_categories where key is not null")).s;
  return [(await names(NEW)) === (await names(OWNER)), await names(NEW)];
});
await check("the new user's settings work: owner_today and a weigh-in", async () => [(await one(NEW, "select public.owner_today() is not null as ok")).ok
  && (await one(NEW, "select public.save_weight($1, 150) as r", [DAY])).r.status === "saved"]);
await check("the new user's plan exercises point at their own exercises", async () => [(await one(NEW, "select bool_and(e.user_id = $1) as ok from public.plan_exercises pe join public.exercises e on e.id = pe.exercise_id", [NEW])).ok === true]);
await check("provisioning again adds nothing, even after the user emptied a list", async () => {
  await one(NEW, "update public.eod_questions set prompt = prompt");
  await db.query("delete from public.eod_questions where user_id = $1", [NEW]);
  const r = (await db.query("select public.provision_user($1) as r", [NEW])).rows[0].r;
  const again = await mine();
  return [r.status === "skipped" && again.eod_questions === 0 && SINGLE.every((t) => again[t] === 1) && again.spend_categories === 8, JSON.stringify({ r, again })];
});
await check("provision_user isn't callable from the API", async () => [(await fails(NEW, "select public.provision_user($1)", [NEW])) === "42501"
  && (await fails(null, "select public.provision_user($1)", [NEW])) === "42501"]);

// ---- Triggers act for the row's user, whoever writes it -----------------------------------
// Inserts that name the second user, through the service key with no user and through the
// service role acting for the owner: each trigger must work on the second user's rows and
// leave every row of the owner's as it was. The owner's future food day is one a targets
// restore would rewrite, and their open Globex entry one the application triggers could close.
await one(OWNER, "select public.log_food('2099-01-01', 'Future oats', 300, 10) as r");
await one(OWNER, "insert into public.application_reminders (noted_date, company, position) values ($1, 'Globex', 'Engineer'), ($1, 'Initech', 'Engineer')", [DAY]);
await one(OTHER, "insert into public.application_reminders (noted_date, company, position) values ($1, 'Globex', 'Engineer'), ($1, 'Initech', 'Engineer')", [DAY]);
await one(OTHER, "update public.application_statuses set name = 'Submitted' where key = 'applied'");

async function ownerPrint() {
  const out = {};
  for (const t of tables) {
    if (t === "lc_catalog") continue;
    out[t] = (await db.query(`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.${t} x where user_id = $1`, [OWNER])).rows[0].h;
  }
  return out;
}
const triggerCallers = [
  ["the service key with no user", null, undefined, "Globex", "2099-01-02", 1234],
  ["the service role acting for the owner", OWNER, "service_role", "Initech", "2099-02-02", 1345],
];
for (const [who, sub, role, company, day, calories] of triggerCallers) {
  const printBefore = await ownerPrint();
  const err = await as(sub, (tx) => tx.exec(`
    insert into public.food_log (user_id, logical_date, description, calories, protein_g, source) values ($1, $2, 'Rice', 200, 4, 'typed');
    insert into public.phases (user_id, name, start_date, calorie_target, protein_target_g) values ($1, 'Cut', $2::date - 1, $3, 140);
    update public.settings set protein_target_g = protein_target_g + 1 where user_id = $1;
    insert into public.applications (user_id, company, position, applied_date, status) values ($1, $4, 'Engineer', $2, 'Applied');`
    .replace(/\$1/g, `'${OTHER}'`).replace(/\$2/g, `'${day}'`).replace(/\$3/g, String(calories)).replace(/\$4/g, `'${company}'`)), role).then(() => null, (e) => e.code ?? e.message);
  await check(`triggers via ${who}: the second user's rows go in`, async () => [err === null, err]);
  await check(`triggers via ${who}: every row of the owner's is unchanged`, async () => {
    const after = await ownerPrint();
    const diff = Object.keys(printBefore).filter((t) => printBefore[t] !== after[t]);
    return [diff.length === 0, diff.join(", ")];
  });
  await check(`triggers via ${who}: the second user's day has their new phase's target`, async () => {
    const r = await one(OTHER, "select calorie_target from public.daily_targets where logical_date = $1", [day]);
    return [r?.calorie_target === calories, JSON.stringify(r)];
  });
  await check(`triggers via ${who}: the application takes the second user's status name`, async () =>
    [(await one(OTHER, "select status from public.applications where company = $1", [company])).status === "Submitted"]);
  await check(`triggers via ${who}: it closes the second user's ${company} entry, not the owner's`, async () => {
    const open = async (u) => (await one(u, "select count(*)::int as n from public.open_application_reminders where company = $1", [company])).n;
    return [(await open(OTHER)) === 0 && (await open(OWNER)) === 1];
  });
}

// ---- Phase 9: recruiting tables -------------------------------------------------------------
// The owner's rows exist above only in tables made before user_ownership, so the
// second-user sweep sees nothing to leak in Phase 9's. Here the owner writes a row into each
// through the app's own functions, and the second user tries to read, write and delete them.
const r9 = async (sub, sql, params = []) => (await one(sub, `select ${sql} as r`, params)).r;
const P9 = {};
const seed9 = async (name, fn) => {
  try {
    P9[name] = await fn();
  } catch (e) {
    results.push({ id: `seeding ${name}`, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
};
await seed9("app", async () => (await r9(OWNER, "public.save_application('Acme9', 'Analyst', $1, 'Applied', null)", [DAY])).row);
await seed9("saved", async () => (await r9(OWNER, "public.add_application_reminder('Saved9', 'Nurse', $1)", [DAY])).row);
await seed9("stage", async () => {
  const status = await one(OWNER, "select id from public.application_statuses where user_id = $1 and key is null order by position limit 1", [OWNER])
    ?? (await r9(OWNER, "public.add_application_status('Phone screen')")).row;
  return r9(OWNER, "public.set_application_status_stage($1, 'interview')", [status.id]);
});
await seed9("details", () => r9(OWNER, "public.set_opportunity_details($1, 'Remote', 'Full-time')", [P9.app.id]));
await seed9("document", async () => {
  const id = crypto.randomUUID();
  const path = `${OWNER}/${id}/${crypto.randomUUID()}`;
  await one(OWNER, "insert into storage.objects (bucket_id, name, metadata) values ('documents', $1, $2) returning 1", [path, { size: 1000, mimetype: "application/pdf" }]);
  return { path, ...(await r9(OWNER, "public.create_document('resume', 'Owner resume', $1, $2, 'r.pdf')", [id, path])) };
});
await seed9("docLink", () => r9(OWNER, "public.link_document_version($1, $2)", [P9.app.id, P9.document.version.id]));
await seed9("event", () => r9(OWNER, "public.schedule_interview_event('Acme9', 'Interview', '2027-03-09', '10:00', 'America/New_York')"));
await seed9("prep", () => r9(OWNER, "public.log_prep_entry($1, p_activity_name => 'Mock interview', p_duration_minutes => 30, p_record_id => $2)", [DAY, P9.app.id]));
await seed9("contact", () => r9(OWNER, "public.add_contact('Sam Owner', p_organization => 'Acme9')"));
await seed9("contactLink", () => r9(OWNER, "public.link_contact_opportunity($1, $2)", [P9.contact.row.id, P9.app.id]));
await seed9("interaction", () => r9(OWNER, "public.add_contact_interaction($1, $2, 'call', 'Talked')", [P9.contact.row.id, DAY]));
await seed9("base", () => r9(OWNER, "public.add_resume_template(null, 'Clinical')"));
await seed9("entry", () => r9(OWNER, "public.add_resume_entry('experience', 'Charge nurse', 'General', null, '2023', null, null, $1)", [[P9.base.row.tag_key]]));
await seed9("inbox", async () => {
  await as(OWNER, (tx) => tx.query("insert into public.inbox_messages (message_id, kind) values ('m-owner-9', 'confirmation')"), "service_role");
  return one(OWNER, "insert into public.pending_inbox_updates (message_id, kind, company, email_date, proposed_status) values ('m-owner-9', 'confirmation', 'Acme9', $1, 'Applied') returning id", [DAY], "service_role");
});
await seed9("inboxOptIn", () => r9(OWNER, "public.set_inbox_scan(true)"));

const PHASE9 = ["application_status_stages", "opportunity_details", "documents", "document_versions", "opportunity_documents",
  "interview_events", "interview_event_changes", "prep_activity_types", "prep_entries", "contacts", "contact_opportunities",
  "contact_interactions", "resume_templates", "resume_entries", "pending_inbox_updates", "inbox_scan"];
for (const t of PHASE9) {
  const ownerRows = (await as(null, (tx) => tx.query(`select count(*)::int as n from public.${t} where user_id = $1`, [OWNER]))).rows[0].n;
  await check(`Phase 9 ${t}: the owner has a row to protect`, async () => [ownerRows > 0, `${ownerRows}`]);
  await check(`Phase 9 ${t}: the second user selects none of the owner's rows`, async () => {
    const n = (await one(OTHER, `select count(*)::int as n from public.${t} where user_id = $1`, [OWNER])).n;
    return [n === 0, `${n}`];
  });
  // A column update the role may make on its own rows; denied or zero rows are both protection.
  await check(`Phase 9 ${t}: the second user's update of the owner's rows touches nothing`, async () => {
    const res = await as(OTHER, (tx) => tx.query(`with u as (update public.${t} set user_id = user_id where user_id = $1 returning 1) select count(*)::int as n from u`, [OWNER]))
      .then((x) => x.rows[0].n, (e) => e.code);
    return [res === 0 || res === "42501", `${res}`];
  });
  await check(`Phase 9 ${t}: the second user's delete of the owner's rows touches nothing`, async () => {
    const res = await as(OTHER, (tx) => tx.query(`with d as (delete from public.${t} where user_id = $1 returning 1) select count(*)::int as n from d`, [OWNER]))
      .then((x) => x.rows[0].n, (e) => e.code);
    const still = (await as(null, (tx) => tx.query(`select count(*)::int as n from public.${t} where user_id = $1`, [OWNER]))).rows[0].n;
    return [(res === 0 || res === "42501") && still === ownerRows, `${res}, owner rows ${ownerRows} -> ${still}`];
  });
  // RLS's with check runs before NOT NULL, so a row naming only the owner is refused by policy,
  // unless a guard trigger refuses it first (child tables check their parent: 23503).
  await check(`Phase 9 ${t}: the second user can't insert a row as the owner`, async () => {
    const code = await fails(OTHER, `insert into public.${t} (user_id) values ($1)`, [OWNER]);
    return [code === "42501" || code === "23503", `${code}`];
  });
  // That guard can't stand in for the policy, so every policy must pin writes to the caller too.
  await check(`Phase 9 ${t}: every write policy is scoped to auth.uid()`, async () => {
    const pols = (await db.query("select policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' and tablename = $1", [t])).rows;
    const scoped = (e) => e != null && /user_id = \( SELECT auth\.uid\(\)/.test(e);
    const bad = pols.filter((p) => p.cmd !== "SELECT" && !(scoped(p.with_check ?? p.qual) && (p.cmd === "INSERT" || scoped(p.qual))));
    const reads = pols.filter((p) => p.cmd === "SELECT" || p.cmd === "ALL").every((p) => scoped(p.qual));
    return [pols.length > 0 && bad.length === 0 && reads, JSON.stringify(pols)];
  });
}
await check("Phase 9: the second user can't sign (read) the owner's document file", async () =>
  [(await one(OTHER, "select count(*)::int as n from storage.objects where name = $1", [P9.document?.path])).n === 0]);
await check("Phase 9: the second user's functions treat the owner's ids as not found", async () => {
  const outs = {
    details: await r9(OTHER, "public.set_opportunity_details($1, 'Mars', null)", [P9.app.id]),
    doc: await r9(OTHER, "public.update_document($1, 'Mine now')", [P9.document.document_id ?? P9.document.document?.id ?? P9.document.version.document_id]),
    link: await r9(OTHER, "public.link_document_version($1, $2)", [P9.app.id, P9.document.version.id]),
    prep: await r9(OTHER, "public.remove_prep_entry($1)", [P9.prep.row.id]),
    contact: await r9(OTHER, "public.update_contact($1, 'Renamed', null, null, null, null, null, null, null)", [P9.contact.row.id]),
    base: await r9(OTHER, "public.update_resume_template($1, 'Mine')", [P9.base.row.id]),
    event: await r9(OTHER, "public.set_interview_event_status($1, 'canceled')", [P9.event.callback.id]),
  };
  const bad = Object.entries(outs).filter(([, o]) => o?.status !== "not_found");
  return [bad.length === 0, JSON.stringify(Object.fromEntries(bad))];
});

// Every unique index on a user's table starts with user_id, so one user's rows can never
// block another's insert (or reveal that it exists by conflicting).
const userTables = (await db.query(`select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`)).rows.map((x) => x.relname);
const badIndexes = (await db.query(`select c.relname as t, i.relname as idx, pg_get_indexdef(x.indexrelid) as def
  from pg_index x join pg_class c on c.oid = x.indrelid join pg_class i on i.oid = x.indexrelid
  where c.relnamespace = 'public'::regnamespace and x.indisunique and not x.indisprimary and c.relname = any($1)
    and (select attname from pg_attribute where attrelid = c.oid and attnum = x.indkey[0]) is distinct from 'user_id'
    -- An index over the row's own id is unique per row already, so it can't collide across users.
    and not exists (select 1 from pg_attribute where attrelid = c.oid and attname = 'id' and attnum = any(x.indkey))`, [userTables])).rows
  // Invites are the owner's alone (owner-only policies), and an email or code is unique across TALOS.
  .filter((b) => b.t !== "invites");
await check("every unique index on a user's table leads with user_id", async () => [badIndexes.length === 0, badIndexes.map((b) => b.def).join("\n       ")]);

// Undo: each Phase 9 table is undoable, and one write per table goes back on Undo.
await check("undoable_table lists every Phase 9 table Undo touches", async () => {
  const missing = [];
  for (const t of PHASE9.filter((x) => !["inbox_scan", "pending_inbox_updates"].includes(x))) {
    if (!(await one(OWNER, "select public.undoable_table($1) as ok", [t])).ok) missing.push(t);
  }
  return [missing.length === 0, missing.join(", ")];
});
const undo9 = [
  ["opportunity_details", () => P9.details, "select count(*)::int as n from public.opportunity_details where deleted_at is null"],
  ["application_status_stages", () => P9.stage, "select count(*)::int as n from public.application_status_stages where deleted_at is null"],
  ["contact_interactions", () => P9.interaction, "select count(*)::int as n from public.contact_interactions where deleted_at is null"],
  ["contact_opportunities", () => P9.contactLink, "select count(*)::int as n from public.contact_opportunities where deleted_at is null"],
  ["opportunity_documents", () => P9.docLink, "select count(*)::int as n from public.opportunity_documents where deleted_at is null"],
  ["prep_entries", () => P9.prep, "select count(*)::int as n from public.prep_entries where deleted_at is null"],
  ["resume_entries", () => P9.entry, "select count(*)::int as n from public.resume_entries where deleted_at is null"],
  ["resume_templates", () => P9.base, "select count(*)::int as n from public.resume_templates where deleted_at is null"],
];
for (const [t, out, countSql] of undo9) {
  await check(`Undo of the owner's last ${t} write takes it back, and redo restores it`, async () => {
    const o = out();
    const before = (await one(OWNER, countSql)).n;
    const u = await r9(OWNER, "public.undo_action($1)", [o.action_id]);
    const mid = (await one(OWNER, countSql)).n;
    // Without a redo id, undo_action(null) would take whatever came last instead.
    const again = u.redo_id ? await r9(OWNER, "public.undo_action($1)", [u.redo_id]) : {};
    const after = (await one(OWNER, countSql)).n;
    const logged = (await one(OWNER, "select table_name from public.actions where id = $1", [o.action_id]))?.table_name;
    return [logged === t && u.status === "done" && mid === before - 1 && again.status === "done" && after === before,
      JSON.stringify({ logged, u: u.status, before, mid, again: again.status, after })];
  });
}

// ---- Report -------------------------------------------------------------------------------
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
