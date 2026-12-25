// Checks 20261225180000_archivable_career_modules and 20261225180100_career_modules_keep_hidden
// on a local PGlite copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-career-modules-archivable.mjs
//
// Before the migration a user with Applications archived can't archive Preparation, Contacts or
// Resume. After them:
//   - that user (Applications archived, so the three cards were hidden) gets all three archived,
//     and nothing else changes; a user with Applications on keeps all three on;
//   - set_tab_archived archives and restores each of 'prep', 'contacts' and 'resume', logging each,
//     without touching 'applications';
//   - save_dashboard_layout can archive them too;
//   - the old keys behave as before ('longterm' invalid, the check still rejects junk, an owner-only
//     tab still can't be restored by a beta user).
// Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261225180000_archivable_career_modules.sql";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const APPLYING = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const KEYS = ["prep", "contacts", "resume"];

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await db.query("select public.provision_user($1)", [FRIEND]);
await db.query("insert into auth.users (id, email) values ($1, 'applying@example.com')", [APPLYING]);
await db.query("select public.provision_user($1)", [APPLYING]);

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
const setArchived = async (tab, on) => (await as(FRIEND, "select public.set_tab_archived($1, $2) as r", [tab, on])).r;

const appsOff = await setArchived("applications", true);
const keysBefore = [];
for (const k of KEYS) keysBefore.push(await setArchived(k, true));
const before = await archived(FRIEND);
const applyingBefore = await archived(APPLYING);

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

await check("before: applications archives, prep/contacts/resume are invalid", async () => [
  appsOff.status === "saved" && keysBefore.every((r) => r.status === "invalid"), JSON.stringify({ appsOff, keysBefore })]);
await check("applications archived: the three are archived too, nothing else changes", async () => {
  const after = await archived(FRIEND);
  return [after.join() === [...before, ...KEYS].sort().join(), JSON.stringify({ before, after })];
});
await check("applications on: archived_tabs is exactly as it was", async () => {
  const after = await archived(APPLYING);
  return [!applyingBefore.includes("applications") && after.join() === applyingBefore.join(), JSON.stringify({ applyingBefore, after })];
});
for (const k of KEYS) {
  await check(`set_tab_archived restores ${k}, logs it, and leaves applications archived`, async () => {
    const n = await actions(FRIEND);
    const r = await setArchived(k, false);
    const a = await archived(FRIEND);
    return [r.status === "saved" && !a.includes(k) && a.includes("applications") && (await actions(FRIEND)) === n + 1, JSON.stringify({ r, a })];
  });
  await check(`set_tab_archived archives ${k} again`, async () => {
    const r = await setArchived(k, true);
    const a = await archived(FRIEND);
    return [r.status === "saved" && a.includes(k) && a.includes("applications"), JSON.stringify({ r, a })];
  });
}
await check("restoring applications leaves the modules as they are", async () => {
  await setArchived("prep", false);
  const r = await setArchived("applications", false);
  const a = await archived(FRIEND);
  return [r.status === "saved" && !a.includes("applications") && a.includes("contacts") && !a.includes("prep"), JSON.stringify({ r, a })];
});
await check("save_dashboard_layout archives prep and restores contacts", async () => {
  await as(FRIEND, "select public.save_dashboard_layout(array['weight'], '[]'::jsonb, '{}'::uuid[], null, array['prep'], array['contacts']) as r");
  const a = await archived(FRIEND);
  return [a.includes("prep") && !a.includes("contacts"), JSON.stringify(a)];
});
await check("longterm is still invalid", async () => {
  const r = await setArchived("longterm", true);
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("a beta user still can't restore behavioral", async () => {
  const r = await setArchived("behavioral", false);
  return [r.status === "refused", JSON.stringify(r)];
});
await check("the check still rejects an unknown key", async () => [
  (await fails(FRIEND, "update public.settings set archived_tabs = array['nope'] where user_id = $1", [FRIEND])) === "23514"]);

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
