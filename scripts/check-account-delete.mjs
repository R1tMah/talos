// Checks Delete account (20261212140000_delete_account) on a local copy of the schema: no
// production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-account-delete.mjs
//
// Seeds the owner and two users, A and B, with rows across many tables (foreign-key chains, a
// delete trigger that writes rows back) and files in every bucket, plus two tables "added later"
// whose names sort parent-before-child, so the first pass is blocked by a reference. Deletes A
// and checks that A has nothing left, that B's and the owner's rows and files are exactly as
// they were, that the owner is refused, and that a retry is harmless. Exits 1 if a check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const A = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const B = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const DAY = "2026-12-01";

const db = await openLocalDb();
await applyMigrations(db);
for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"]]) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);

async function as(sub, fn, role = sub ? "authenticated" : "service_role") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = [], role) => (await as(sub, (tx) => tx.query(sql, params), role)).rows[0];
const fails = (sub, sql, params = [], role) => as(sub, (tx) => tx.query(sql, params), role).then(() => null, (e) => e.code ?? e.message);

// ---- Tables added after the migration: the function must find them itself -------------------
await db.exec(`
  create table public.aa_later_parent (id uuid primary key default gen_random_uuid(), user_id uuid not null default public.default_user_id() references auth.users(id));
  create table public.zz_later_child (id uuid primary key default gen_random_uuid(), user_id uuid not null default public.default_user_id() references auth.users(id), parent uuid not null references public.aa_later_parent(id));
`);

// ---- Seed: the same entries for each user -----------------------------------------------------
async function seed(user) {
  const s = (sql, params = []) => one(user, sql, params);
  await s("select public.save_weight($1, 180.5)", [DAY]);
  await s("select public.log_food($1, 'Oats', 300, 10)", [DAY]);
  await s("select public.add_note('journal', $1, 'A day')", [DAY]);
  await s("select public.log_spending($1, 12.5, 'Lunch', 'Groceries')", [DAY]);
  await s("select public.add_application_reminder('Acme', 'Engineer', $1)", [DAY]);
  const season = (await s("select public.add_season('Fall', 'Plan') as r")).r;
  await s("select public.add_season_note(($1::jsonb #>> '{row,id}')::uuid, $2, 'Note', 'Body')", [JSON.stringify(season), DAY]);
  await s("select public.add_phase($1, null, 'Cut', 2000, 150, '')", [DAY]);
  await db.query("with p as (insert into public.aa_later_parent (user_id) values ($1) returning id) insert into public.zz_later_child (user_id, parent) select $1, id from p", [user]);
  for (const bucket of ["resumes", "job-attachments", "letter-pictures"]) {
    await db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, `${user}/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`]);
  }
}
for (const u of [OWNER, A, B]) await seed(u);
// An old-path file (before per-user folders) is the owner's.
await db.query("insert into storage.objects (bucket_id, name) values ('resumes', $1)", [`${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`]);

const tables = (await db.query(`
  select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)).rows.map((r) => r.relname);

/** Rows per table that are this user's, as the superuser sees them (no RLS). */
async function rowsOf(user) {
  const out = {};
  for (const t of tables) out[t] = Number((await db.query(`select count(*)::int as n from public.${t} where user_id = $1`, [user])).rows[0].n);
  return out;
}
const total = (counts) => Object.values(counts).reduce((a, n) => a + n, 0);
const filesOf = async (prefix) => Number((await db.query("select count(*)::int as n from storage.objects where name like $1", [`${prefix}%`])).rows[0].n);
const allFiles = async () => Number((await db.query("select count(*)::int as n from storage.objects")).rows[0].n);
const diff = (a, b) => Object.keys(a).filter((t) => a[t] !== b[t]).map((t) => `${t}: ${a[t]} -> ${b[t]}`).join(", ");

const before = { owner: await rowsOf(OWNER), a: await rowsOf(A), b: await rowsOf(B), files: await allFiles(), aFiles: await filesOf(`${A}/`) };

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("the seed gave A rows in many tables, the later ones included", async () => {
  const filled = tables.filter((t) => before.a[t] > 0);
  return [filled.length >= 15 && before.a.zz_later_child === 1 && before.a.daily_targets > 0, filled.join(", ")];
});

// ---- Who may call it ------------------------------------------------------------------------
await check("a signed-in user can't call delete_account_rows", async () => [(await fails(A, "select public.delete_account_rows($1)", [A])) === "42501"]);
await check("a signed-in user can't list files with account_storage_paths", async () => [(await fails(A, "select * from public.account_storage_paths($1)", [A])) === "42501"]);
await check("the owner is refused", async () => [(await fails(null, "select public.delete_account_rows($1)", [OWNER])) === "42501"]);
await check("the owner's files are never listed", async () => [(await as(null, (tx) => tx.query("select * from public.account_storage_paths($1)", [OWNER]))).rows.length === 0]);
await check("refusing the owner deleted none of the owner's rows", async () => [total(await rowsOf(OWNER)) === total(before.owner)]);

// ---- Files ----------------------------------------------------------------------------------
const paths = (await as(null, (tx) => tx.query("select * from public.account_storage_paths($1)", [A]))).rows;
await check("account_storage_paths lists A's files in every bucket, and only A's", async () => [
  paths.length === before.aFiles && paths.length === 3 && paths.every((p) => p.path.startsWith(`${A}/`)) && new Set(paths.map((p) => p.bucket)).size === 3,
  JSON.stringify(paths),
]);
// The route removes them through the Storage API; here, straight from the table.
for (const p of paths) await db.query("delete from storage.objects where bucket_id = $1 and name = $2", [p.bucket, p.path]);

// ---- Rows -----------------------------------------------------------------------------------
let counts = {};
await check("delete_account_rows succeeds for A", async () => {
  counts = (await one(null, "select public.delete_account_rows($1, $2) as r", [A, paths.length])).r;
  return [true];
});
const afterA = await rowsOf(A);
await check("A has no rows left in any table", async () => [total(afterA) === 0, diff(before.a, afterA)]);
await check("the counts returned cover what A had", async () => [
  tables.every((t) => before.a[t] === 0 || (counts[t] ?? 0) >= before.a[t]),
  JSON.stringify(counts),
]);
await check("B's rows are exactly as they were", async () => {
  const now = await rowsOf(B);
  return [total(now) === total(before.b) && !diff(before.b, now), diff(before.b, now)];
});
await check("the owner's rows are exactly as they were", async () => {
  const now = await rowsOf(OWNER);
  return [total(now) === total(before.owner) && !diff(before.owner, now), diff(before.owner, now)];
});
await check("B's and the owner's files are all still there", async () => [(await allFiles()) === before.files - paths.length]);

// ---- The log --------------------------------------------------------------------------------
const log = (await db.query("select * from public.account_deletions where deleted_user = $1", [A])).rows[0];
await check("the deletion is logged with counts and no personal data", async () => [
  log && log.files_deleted === 3 && log.rows_deleted.weights === 1 && log.rows_deleted_at && !JSON.stringify(log).includes("example.com"),
  JSON.stringify(log),
]);
await check("only the owner reads the log", async () => {
  const owner = (await one(OWNER, "select count(*)::int as n from public.account_deletions")).n;
  const b = (await one(B, "select count(*)::int as n from public.account_deletions")).n;
  return [owner === 1 && b === 0, `${owner} ${b}`];
});

// ---- Retry ----------------------------------------------------------------------------------
const again = (await one(null, "select public.delete_account_rows($1, 0) as r", [A]).catch((e) => ({ r: { threw: e.message } }))).r;
const log2 = (await db.query("select * from public.account_deletions where deleted_user = $1", [A])).rows[0];
await check("running it again deletes nothing and keeps the log", async () => [
  Object.keys(again).length === 0 && log2.files_deleted === 3 && log2.rows_deleted.weights === 1,
  `${JSON.stringify(again)} ${JSON.stringify(log2)}`,
]);
await check("after its rows are gone, A's auth user can be deleted", async () => [(await fails(null, "delete from auth.users where id = $1", [A], "postgres")) === null]);
await check("B's rows survive A's auth user going", async () => [total(await rowsOf(B)) === total(before.b)]);

// ---- Report ---------------------------------------------------------------------------------
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
