// Checks 20261223150000_opportunity_details on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-opportunity-details.mjs
//
// An opportunity's location and employment type are saved against its opportunity ID, so they
// survive applying (saved → applied), read back from either record's id, and stay one row
// through edits, clearing and Undo; another user can't read, write or attach details to
// someone else's opportunity. Exits 1 if any check fails. tests/db/opportunity_details.sql
// checks the same once the migration is applied.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261223150000_opportunity_details.sql";
const ME = "0b1b1b1b-0b1b-4b1b-8b1b-0b1b1b1b1b1b";
const FRIEND = "0c1c1c1c-0c1c-4c1c-8c1c-0c1c1c1c1c1c";

const db = await openLocalDb();
async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, `select ${sql} as r`, params)).r;

// A job saved before the migration, applied after it: details written in between must follow.
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'friend@example.com')", [ME, FRIEND]);
const savedId = (await r(ME, "public.add_job('City Hospital', 'Night Nurse', '', '', '2026-12-01')")).row.id;
await applyMigrations(db, { from: MIGRATION });

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const get = (sub, id) => r(sub, "public.get_opportunity_details($1)", [id]);
const set = (sub, id, loc, type) => r(sub, "public.set_opportunity_details($1, $2, $3)", [id, loc, type]);
const rows = (sub) => as(sub, "select * from public.opportunity_details order by created_at");

let firstAction;
await check("a saved job's details are stored under its opportunity ID, trimmed, with an action", async () => {
  const out = await set(ME, savedId, "  Boston, MA ", " Part-time ");
  firstAction = out.action_id;
  const d = await get(ME, savedId);
  return [out.status === "saved" && out.row.opportunity_id === savedId && out.action_id && d.location === "Boston, MA" && d.employment_type === "Part-time", JSON.stringify({ out, d })];
});

await check("an unchanged write logs nothing", async () => {
  const out = await set(ME, savedId, "Boston, MA", "Part-time");
  return [out.status === "saved" && out.action_id === null, JSON.stringify(out)];
});

let appId;
await check("applying keeps the details: they read back from the application's id", async () => {
  appId = (await r(ME, "public.apply_application_reminder($1, '2026-12-03')", [savedId])).row.id;
  const d = await get(ME, appId);
  return [d.location === "Boston, MA" && d.employment_type === "Part-time", JSON.stringify(d)];
});

let editAction;
await check("editing through the application's id changes the same row, not a second one", async () => {
  const out = await set(ME, appId, "Remote", "Part-time");
  editAction = out.action_id;
  const all = await rows(ME);
  return [out.status === "saved" && all.length === 1 && all[0].location === "Remote" && all[0].opportunity_id === savedId, JSON.stringify(all)];
});

await check("Undo of the edit puts the old location back", async () => {
  const u = await r(ME, "public.undo_action($1)", [editAction]);
  const d = await get(ME, appId);
  return [u.status === "done" && d.location === "Boston, MA", JSON.stringify({ u, d })];
});

await check("Undo of the first save removes the details (soft delete), and a new save reuses the row", async () => {
  const u = await r(ME, "public.undo_action($1)", [firstAction]);
  const gone = await get(ME, savedId);
  const again = await set(ME, appId, "Chicago", null);
  const all = await rows(ME);
  return [
    u.status === "done" && gone.location === null && gone.employment_type === null
      && again.status === "saved" && all.length === 1 && all[0].deleted_at === null && all[0].location === "Chicago" && all[0].employment_type === null,
    JSON.stringify({ u, gone, again, all }),
  ];
});

await check("clearing both keeps the row with nulls (logged), and reads as none", async () => {
  const out = await set(ME, appId, "  ", "");
  const d = await get(ME, appId);
  const all = await rows(ME);
  return [out.status === "saved" && out.action_id && d.location === null && all.length === 1 && all[0].deleted_at === null, JSON.stringify({ out, d, all })];
});

await check("an already-applied job takes details under the application's own id", async () => {
  const app = (await r(ME, "public.add_job('Corner Store', 'Sales Associate', '', '', '2026-12-05', true)")).row;
  const out = await set(ME, app.id, "Denver", "Full-time");
  const d = await get(ME, app.id);
  return [out.row.opportunity_id === app.id && d.employment_type === "Full-time", JSON.stringify({ out, d })];
});

// Saved twice (once while the first was applied), the first application removed, then the
// second applied: the application absorbs both to-apply rows, and its opportunity ID becomes
// the earliest one's, so details stored under the second must still be found.
await check("details survive a merge: stored under a to-apply row that now resolves to an older one", async () => {
  const r1 = (await r(ME, "public.add_job('Bakery', 'Baker', '', '', '2026-12-06')")).row.id;
  const a1 = (await r(ME, "public.apply_application_reminder($1, '2026-12-06')", [r1])).row.id;
  const r2 = (await r(ME, "public.add_job('Bakery', 'Baker', '', '', '2026-12-07')")).row.id;
  await set(ME, r2, "Austin", "Seasonal");
  await r(ME, "public.delete_application($1)", [a1]);
  const a2 = (await r(ME, "public.apply_application_reminder($1, '2026-12-08')", [r2])).row.id;
  const opp = await r(ME, "public.opportunity_id($1)", [a2]);
  const d = await get(ME, a2);
  const edit = await set(ME, a2, "Austin, TX", "Seasonal");
  const bakery = (await rows(ME)).filter((x) => x.opportunity_id === r1 || x.opportunity_id === r2);
  return [opp === r1 && d.location === "Austin" && edit.row.opportunity_id === r2 && bakery.length === 1, JSON.stringify({ opp, r1, r2, d, edit, bakery })];
});

await check("too long is refused, nothing written", async () => {
  const a = await set(ME, appId, "x".repeat(201), null);
  const b = await set(ME, appId, null, "x".repeat(101));
  return [a.status === "invalid" && b.status === "invalid" && (await get(ME, appId)).location === null, JSON.stringify({ a, b })];
});

await check("an id that isn't a job is not_found", async () => {
  const out = await set(ME, "00000000-0000-4000-8000-000000000000", "x", null);
  return [out.status === "not_found", JSON.stringify(out)];
});

// ==== Another user ==========================================================================
await set(ME, appId, "Boston, MA", "Part-time");

await check("another user can't write details onto my job (not_found, nothing written)", async () => {
  const out = await set(FRIEND, appId, "Hacked", null);
  const mine = await get(ME, appId);
  return [out.status === "not_found" && mine.location === "Boston, MA" && (await rows(FRIEND)).length === 0, JSON.stringify({ out, mine })];
});

await check("another user reads none of my details", async () => {
  const d = await get(FRIEND, appId);
  const direct = await rows(FRIEND);
  return [d.location === null && d.employment_type === null && direct.length === 0, JSON.stringify({ d, direct })];
});

await check("another user can't insert a row as me or update mine directly", async () => {
  let refused = false;
  try {
    await as(FRIEND, "insert into public.opportunity_details (user_id, opportunity_id, location) values ($1, $2, 'x')", [ME, appId]);
  } catch (e) {
    refused = e.code === "42501";
  }
  const updated = await as(FRIEND, "update public.opportunity_details set location = 'x' returning id");
  return [refused && updated.length === 0 && (await get(ME, appId)).location === "Boston, MA", JSON.stringify({ refused, updated })];
});

await check("another user's own row pointing at my job id never shows up for me", async () => {
  await as(FRIEND, "insert into public.opportunity_details (opportunity_id, location) values ($1, 'Theirs')", [savedId]);
  const d = await get(ME, appId);
  return [d.location === "Boston, MA" && (await get(FRIEND, appId)).location === null, JSON.stringify(d)];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
