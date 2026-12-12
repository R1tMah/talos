// Checks 20261213150000_talos_owner_only on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-talos-owner-only.mjs
//
// A beta user has Talos Improvements on and a talos note before the migration; after it, theirs
// is archived and stays archived by any route, they can't add a talos note, a user who signs up
// afterwards starts with it archived, and the owner keeps all of it. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213150000_talos_owner_only.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const LATER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const DAY = "2026-12-12";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await db.query("select public.provision_user($1)", [FRIEND]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${sub ? "authenticated" : "service_role"}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role: "authenticated" } : { role: "service_role" })]);
    return (await tx.query(sql, params)).rows[0];
  });
}
const fails = (sub, sql, params) => as(sub, sql, params).then(() => null, (e) => e.code ?? e.message);
const archived = async (user) => (await db.query("select archived_tabs from public.settings where user_id = $1", [user])).rows[0]?.archived_tabs ?? null;
const hasTalos = async (user) => (await archived(user))?.includes("talos");

// Before: the friend unarchives everything (as onboarding could) and writes a talos note.
await as(FRIEND, "select public.set_tab_archived('talos', false) as r");
const beforeArchived = await archived(FRIEND);
const beforeNote = (await as(FRIEND, "select public.add_note('talos', $1, 'an idea from before') as r", [DAY])).r;
await as(OWNER, "select public.set_tab_archived('journal', true) as r");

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

await check("before the migration a beta user had talos on and could write a talos note", async () => [
  !beforeArchived.includes("talos") && beforeNote.status === "saved", JSON.stringify({ beforeArchived, beforeNote })]);
await check("the backfill archives it for them", async () => [await hasTalos(FRIEND), JSON.stringify(await archived(FRIEND))]);
await check("the owner's tabs are untouched", async () => {
  const a = await archived(OWNER);
  return [!a.includes("talos") && a.includes("journal"), JSON.stringify(a)];
});
await check("their old talos note is still there (soft delete only)", async () => [
  (await db.query("select count(*)::int as n from public.notes where user_id = $1 and kind = 'talos' and deleted_at is null", [FRIEND])).rows[0].n === 1]);
await check("set_tab_archived refuses to unarchive talos for them", async () => {
  const r = (await as(FRIEND, "select public.set_tab_archived('talos', false) as r")).r;
  return [r.status === "refused" && (await hasTalos(FRIEND)), JSON.stringify(r)];
});
await check("archiving it again is a no-op", async () => [(await as(FRIEND, "select public.set_tab_archived('talos', true) as r")).r.status === "unchanged"]);
await check("they still archive and unarchive other tabs", async () => {
  const a = (await as(FRIEND, "select public.set_tab_archived('runs', true) as r")).r;
  const b = (await as(FRIEND, "select public.set_tab_archived('runs', false) as r")).r;
  return [a.status === "saved" && b.status === "saved" && (await hasTalos(FRIEND)), JSON.stringify(await archived(FRIEND))];
});
await check("not even the service key takes it out of their archived tabs", async () => {
  await as(null, "update public.settings set archived_tabs = '{}' where user_id = $1", [FRIEND]);
  return [await hasTalos(FRIEND), JSON.stringify(await archived(FRIEND))];
});
await check("add_note refuses a talos note for them", async () => [
  (await fails(FRIEND, "select public.add_note('talos', $1, 'a new idea') as r", [DAY])) === "42501"]);
await check("nor can a note of theirs be turned into one", async () => {
  const id = (await as(FRIEND, "select public.add_note('journal', $1, 'a day') as r", [DAY])).r.row.id;
  return [(await fails(null, "update public.notes set kind = 'talos' where id = $1", [id])) === "42501"];
});
await check("they still write other notes", async () => [(await as(FRIEND, "select public.add_note('content', $1, 'a video') as r", [DAY])).r.status === "saved"]);
await check("their old talos note can still be deleted", async () => {
  const id = beforeNote.row.id;
  return [(await fails(FRIEND, "update public.notes set deleted_at = now() where id = $1", [id])) === null];
});
await check("a user who signs up afterwards starts with talos archived", async () => {
  await db.query("insert into auth.users (id, email) values ($1, 'later@example.com')", [LATER]);
  await db.query("select public.provision_user($1)", [LATER]);
  return [await hasTalos(LATER), JSON.stringify(await archived(LATER))];
});
await check("the owner adds a talos note", async () => [(await as(OWNER, "select public.add_note('talos', $1, 'owner idea') as r", [DAY])).r.status === "saved"]);
await check("the owner archives and unarchives talos", async () => {
  const a = (await as(OWNER, "select public.set_tab_archived('talos', true) as r")).r;
  const b = (await as(OWNER, "select public.set_tab_archived('talos', false) as r")).r;
  return [a.status === "saved" && b.status === "saved" && !(await hasTalos(OWNER)), JSON.stringify({ a: a.status, b: b.status })];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
