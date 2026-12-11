// Runs the demo seed against a local copy of the schema (PGlite): no production access.
//
//   PGLITE_DIR=/path/outside/repo node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-demo-seed.mjs
//
// The owner's rows are written before the ownership migration, as in
// check-user-isolation.mjs, including an open "to apply" entry for a company the demo also
// applies to (the application triggers match those by company name). Then the seed runs as
// the demo user, the way npm run demo-seed does, and the checks below show the owner's rows
// are byte-for-byte unchanged, the demo user sees only its own, and --reset removes exactly
// the demo user's rows. Exits 1 if any check fails.

import { logicalDateIn } from "../lib/date.ts";
import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";
import { buildDemoData, DEMO_TIMEZONE } from "./demo/demoData.mjs";
import { OWNED_TABLES } from "./demo/ownedTables.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";
import { seedDemo } from "./demo/seedDemo.mjs";

const OWNERSHIP = "20261211100000_user_ownership.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const DEMO = "d3d3d3d3-0000-4000-8000-000000000001";
const DAY = "2026-12-01";

const db = await openLocalDb();
await applyMigrations(db, { to: OWNERSHIP });

async function as(sub, fn) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${sub ? "authenticated" : "service_role"}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role: "authenticated" } : { role: "service_role" })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = []) => (await as(sub, (tx) => tx.query(sql, params))).rows[0];

// The local stand-in for supabaseAdapter, all through the service key with no user: the rows
// name their user, and the triggers they fire must act for that user, not the caller.
const q = (c) => `"${c.replace(/"/g, '""')}"`;
const local = {
  async insert(table, rows) {
    const cols = Object.keys(rows[0]).map(q).join(", ");
    await as(null, (tx) => tx.query(`insert into public.${q(table)} (${cols}) select ${cols} from jsonb_populate_recordset(null::public.${q(table)}, $1::jsonb)`, [JSON.stringify(rows)]));
  },
  async deleteRows(table, filter) {
    const [[column, value], ...rest] = Object.entries(filter);
    if (rest.length) throw new Error("one filter column only");
    return (await as(null, (tx) => tx.query(`delete from public.${q(table)} where ${q(column)} = $1`, [value]))).affectedRows;
  },
};

// ---- The owner's data ---------------------------------------------------------------------
await db.query("insert into public.lc_catalog (title, difficulty, topic) values ('Two Sum', 'Easy', 'Arrays')");
await one(OWNER, "select public.save_weight($1, 180.5) as r", [DAY]);
await one(OWNER, "select public.log_food($1, 'Oats', 300, 10) as r", [DAY]);
await one(OWNER, "select public.add_note('journal', $1, 'A day') as r", [DAY]);
await one(OWNER, "select public.log_spending($1, 12.5, 'Lunch', 'Groceries') as r", [DAY]);
await one(OWNER, "select public.set_targets($1, 2100, 165) as r", [DAY]);
await one(OWNER, "insert into public.application_reminders (noted_date, company, position) values ($1, 'Northwind Labs', 'Software Engineer, New Grad') returning id", [DAY]);
await applyMigrations(db, { from: OWNERSHIP });

// Owned means it has a user_id: lc_catalog is shared, and account_deletions names users that no longer exist.
const owned = (await db.query(`select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)).rows.map((r) => r.relname);

// Every table's rows of one user, as one hash: any change to any of them changes it.
async function fingerprint(user) {
  const out = {};
  for (const t of owned) {
    out[t] = (await db.query(`select count(*)::int as n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.${q(t)} x where user_id = $1`, [user])).rows[0].h;
  }
  out.lc_catalog = (await db.query("select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.lc_catalog x")).rows[0].h;
  return out;
}
async function rowsOf(user) {
  let n = 0;
  for (const t of owned) n += (await db.query(`select count(*)::int as n from public.${q(t)} where user_id = $1`, [user])).rows[0].n;
  return n;
}

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const sameAs = (before, after) => Object.keys(before).filter((t) => before[t] !== after[t]);

const ownerBefore = await fingerprint(OWNER);
await check("the owner has rows to protect", async () => [(await rowsOf(OWNER)) > 50]);
await check("the owner's open Northwind Labs entry is open before the seed", async () =>
  [(await one(OWNER, "select count(*)::int as n from public.open_application_reminders where company = 'Northwind Labs'")).n === 1]);

// ---- Seed ---------------------------------------------------------------------------------
await db.query("insert into auth.users (id, email) values ($1, 'demo@talos.app')", [DEMO]);
const today = logicalDateIn(DEMO_TIMEZONE);
const data = buildDemoData({ userId: DEMO, today });
let written = {};
await check("the seed succeeds", async () => {
  // Signing up provisioned default settings and lists, which the demo data replaces.
  await resetDemoUser(local, DEMO);
  written = await seedDemo(local, data);
  return [true];
});

await check("the owner's rows are unchanged by the seed", async () => {
  const diff = sameAs(ownerBefore, await fingerprint(OWNER));
  return [diff.length === 0, diff.join(", ")];
});
await check("the owner's Northwind Labs entry is still open (the demo's application didn't close it)", async () =>
  [(await one(OWNER, "select count(*)::int as n from public.open_application_reminders where company = 'Northwind Labs'")).n === 1]);

const wrongCount = [];
for (const [t, rows] of data.tables) {
  const n = (await one(DEMO, `select count(*)::int as n from public.${q(t)}`)).n;
  if (n !== rows.length) wrongCount.push(`${t}: ${n} of ${rows.length}`);
}
await check("the demo user sees every row written, table by table", async () => [wrongCount.length === 0, wrongCount.join(", ")]);

const foreign = [];
for (const t of owned) {
  try {
    const n = (await one(DEMO, `select count(*)::int as n from public.${q(t)} where user_id <> $1`, [DEMO])).n;
    if (n) foreign.push(`${t}: ${n}`);
  } catch {
    // A table the signed-in role can't read at all (as for every user) shows them nothing.
  }
}
await check("the demo user sees no one else's rows", async () => [foreign.length === 0, foreign.join(", ")]);
await check("the owner sees none of the demo user's rows", async () => {
  const leaked = [];
  for (const t of owned) {
    try {
      const n = (await one(OWNER, `select count(*)::int as n from public.${q(t)} where user_id = $1`, [DEMO])).n;
      if (n) leaked.push(`${t}: ${n}`);
    } catch {
      // unreadable for the owner too
    }
  }
  return [leaked.length === 0, leaked.join(", ")];
});

const { meta } = data;
await check("each logged day stored the demo user's own phase targets", async () => {
  const r = await one(DEMO, `select count(*)::int as days,
      count(*) filter (where calorie_target = case when logical_date < $1 then $2::int else $3::int end)::int as right_target
    from public.daily_targets`, [meta.maintainFrom, meta.cut.calories, meta.maintain.calories]);
  return [r.days === 90 && r.right_target === 90, JSON.stringify(r)];
});
await check("daily_totals shows 90 days for the demo user", async () => [(await one(DEMO, "select count(*)::int as n from public.daily_totals")).n === 90]);
await check("today's targets for the demo user are the Maintain phase", async () => {
  const r = await one(DEMO, "select * from public.targets_for($1)", [today]);
  return [r.calorie_target === meta.maintain.calories, JSON.stringify(r)];
});
await check("every application's status is one of the demo user's statuses", async () =>
  [(await one(DEMO, "select count(*)::int as n from public.applications a where not exists (select 1 from public.application_statuses s where s.name = a.status)")).n === 0]);
await check("the redo queue has entries", async () => [(await one(DEMO, "select count(*)::int as n from public.redo_queue")).n > 0]);
await check("open reminders: two overdue, two due within three days", async () => {
  const r = await one(DEMO, "select count(*) filter (where due_date < $1)::int as overdue, count(*) filter (where due_date between $1 and $1::date + 3)::int as soon from public.open_reminders", [today]);
  return [r.overdue === 2 && r.soon === 2, JSON.stringify(r)];
});
await check("the to-apply list has five open entries", async () => [(await one(DEMO, "select count(*)::int as n from public.open_application_reminders")).n === 5]);

// ---- Reset --------------------------------------------------------------------------------
await check("reset refuses the owner's id and deletes nothing", async () => {
  const before = await rowsOf(OWNER);
  const refused = await resetDemoUser(local, OWNER).then(() => false, () => true);
  return [refused && (await rowsOf(OWNER)) === before];
});
await check("reset removes every demo row", async () => {
  await resetDemoUser(local, DEMO);
  const left = await rowsOf(DEMO);
  return [left === 0, `${left} left`];
});
await check("the owner's rows are unchanged by the reset", async () => {
  const diff = sameAs(ownerBefore, await fingerprint(OWNER));
  return [diff.length === 0, diff.join(", ")];
});
await check("the seed runs again after a reset, the same rows", async () => {
  const again = await seedDemo(local, buildDemoData({ userId: DEMO, today }));
  return [JSON.stringify(again) === JSON.stringify(written)];
});
await check("every owned table is in the reset's list", async () => {
  const missing = owned.filter((t) => !OWNED_TABLES.includes(t));
  return [missing.length === 0, missing.join(", ")];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
