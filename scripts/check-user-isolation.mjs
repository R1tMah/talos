// Checks multi-user data separation on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-user-isolation.mjs
//
// PGLITE_DIR is a folder where `npm i @electric-sql/pglite` was run. The script replays every
// migration before 20261211100000_user_ownership into PGlite, writes some rows as the owner,
// applies the rest, and then checks what the owner, a second user and the service key can
// see and do. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const OWNERSHIP = "20261211100000_user_ownership.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const OTHER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const DAY = "2026-12-01";

const db = await openLocalDb();
await applyMigrations(db, { to: OWNERSHIP });

// Runs fn in its own transaction, as a signed-in user (or as the service key when sub is
// null), committed, so the deferred category checks fire as they do in the app.
async function as(sub, fn) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${sub ? "authenticated" : "service_role"}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role: "authenticated" } : { role: "service_role" })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = []) => (await as(sub, (tx) => tx.query(sql, params))).rows[0];
// The SQLSTATE a statement fails with, at commit included, or null if it succeeds.
const fails = (sub, sql, params = []) => as(sub, (tx) => tx.query(sql, params)).then(() => null, (e) => e.code ?? e.message);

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
const leaked = tables.filter((t) => t !== "lc_catalog" && other[t] !== null && other[t] !== 0);
await check("second user sees none of the owner's rows", async () => [leaked.length === 0, leaked.map((t) => `${t}: ${other[t]}`).join(", ")]);
await check("second user reads the shared catalog", async () => [other.lc_catalog > 0 && other.lc_catalog === owner.lc_catalog]);
const unreadable = tables.filter((t) => other[t] === null);
await check("second user is refused the same tables as the owner", async () => [unreadable.every((t) => owner[t] === null), unreadable.join(", ")]);

await check("second user saves a settings row", async () => [(await fails(OTHER, "insert into public.settings default values")) === null]);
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
await check("second user can't spend in a category only the owner has", async () => [(await fails(OTHER, "select public.log_spending($1, 3, 'Bus', 'Groceries')", [DAY])) === "23514"]);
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

// ---- Service key, no login: lands as the owner (the temporary fallback) -------------------
const svc = await value("svc", null, "insert into public.weights (logical_date, weight_lb) values ('2026-12-05', 179) returning user_id");
await check("a service-key insert lands with the owner's user_id", async () => [svc.user_id === OWNER]);
await check("service-key RPCs read the owner's settings row", async () => [(await one(null, "select public.owner_today() = (now() at time zone timezone - interval '4 hours')::date as ok from public.settings where user_id = $1", [OWNER])).ok]);

// ---- Report -------------------------------------------------------------------------------
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
