// Checks 20261218100000_archivable_lifts on a local PGlite copy of the schema: no production
// access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-lifts-archivable.mjs
//
// Before the migration a user with Weight archived can't archive Lifts. After it:
//   - their archived_tabs is exactly what it was (no backfill: Lifts isn't hidden for them);
//   - set_tab_archived archives and restores 'lifts', logging each, without touching 'weight';
//   - save_dashboard_layout can archive 'lifts' too;
//   - the other keys still behave as before ('longterm' invalid, the check still rejects junk).
// Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261218100000_archivable_lifts.sql";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await db.query("select public.provision_user($1)", [FRIEND]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows[0];
  });
}
const fails = (sub, sql, params) => as(sub, sql, params).then(() => null, (e) => e.code ?? e.message);
const archived = async (user) => (await db.query("select archived_tabs from public.settings where user_id = $1", [user])).rows[0]?.archived_tabs ?? null;
const actions = async (user) => Number((await db.query("select count(*) n from public.actions where user_id = $1 and table_name = 'settings'", [user])).rows[0].n);

const weightOff = (await as(FRIEND, "select public.set_tab_archived('weight', true) as r")).r;
const liftsBefore = (await as(FRIEND, "select public.set_tab_archived('lifts', true) as r")).r;
const before = await archived(FRIEND);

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

await check("before: weight archives, lifts is invalid", async () => [
  weightOff.status === "saved" && liftsBefore.status === "invalid", JSON.stringify({ weightOff, liftsBefore })]);
await check("the migration leaves archived_tabs as it was (no backfill)", async () => {
  const after = await archived(FRIEND);
  return [after.join() === before.join() && !after.includes("lifts"), JSON.stringify({ before, after })];
});
await check("set_tab_archived archives lifts, logs it, and leaves weight archived", async () => {
  const n = await actions(FRIEND);
  const r = (await as(FRIEND, "select public.set_tab_archived('lifts', true) as r")).r;
  const a = await archived(FRIEND);
  return [r.status === "saved" && a.includes("lifts") && a.includes("weight") && (await actions(FRIEND)) === n + 1, JSON.stringify({ r, a })];
});
await check("set_tab_archived restores lifts", async () => {
  const r = (await as(FRIEND, "select public.set_tab_archived('lifts', false) as r")).r;
  const a = await archived(FRIEND);
  return [r.status === "saved" && !a.includes("lifts") && a.includes("weight"), JSON.stringify({ r, a })];
});
await check("save_dashboard_layout archives lifts", async () => {
  await as(FRIEND, "select public.save_dashboard_layout(array['weight'], '[]'::jsonb, '{}'::uuid[], null, array['lifts'], '{}'::text[]) as r");
  return [(await archived(FRIEND)).includes("lifts"), JSON.stringify(await archived(FRIEND))];
});
await check("longterm is still invalid", async () => {
  const r = (await as(FRIEND, "select public.set_tab_archived('longterm', true) as r")).r;
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("the check still rejects an unknown key", async () => [
  (await fails(FRIEND, "update public.settings set archived_tabs = array['nope'] where user_id = $1", [FRIEND])) === "23514"]);

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
