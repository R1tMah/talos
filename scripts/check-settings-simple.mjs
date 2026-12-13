// Checks 20261213210000_settings_simple on a local PGlite copy of the schema: no production
// access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-settings-simple.mjs
//
// Before the migration: a beta user turns Google on, archives Long Term, and doesn't have Chess
// archived (while another existing user had no Chess archived either). After the migration:
//   - Google is off for the beta user and refused by set_feature and service role (owner keeps it).
//   - Long Term is unarchived for the existing user and refused by set_tab_archived and check.
//   - Existing users' Chess choice is untouched, while a user provisioned afterwards starts with
//     Chess (plus talos, learning, behavioral) archived and can unarchive it.
// Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213210000_settings_simple.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const LATER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";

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
const googleOn = async (user) => (await db.query("select enabled from public.user_features where user_id = $1 and feature = 'google'", [user])).rows[0]?.enabled;
const archived = async (user) => (await db.query("select archived_tabs from public.settings where user_id = $1", [user])).rows[0]?.archived_tabs ?? null;

const beforeGoogle = (await as(FRIEND, "select public.set_feature('google', true) as r")).r;
const beforeLongterm = (await as(FRIEND, "select public.set_tab_archived('longterm', true) as r")).r;
await as(OWNER, "select public.set_tab_archived('longterm', true) as r");
const ownerBeforeArchived = await archived(OWNER);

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

await check("before migration: friend could turn Google on and archive longterm", async () => [
  beforeGoogle.enabled === true && beforeLongterm.status === "saved", JSON.stringify({ beforeGoogle, beforeLongterm })]);
await check("migration turns Google off for non-owner and keeps it on for owner", async () => [
  (await googleOn(FRIEND)) === false && (await googleOn(OWNER)) === true]);
await check("set_feature refuses Google for non-owner", async () => {
  const r = (await as(FRIEND, "select public.set_feature('google', true) as r")).r;
  return [r.status === "refused" && (await googleOn(FRIEND)) === false, JSON.stringify(r)];
});
await check("not even service role turns Google on for non-owner", async () => [
  (await fails(null, "update public.user_features set enabled = true where user_id = $1 and feature = 'google'", [FRIEND])) === "42501"]);
await check("owner can toggle Google", async () => [
  (await as(OWNER, "select public.set_feature('google', false) as r")).r.enabled === false
  && (await as(OWNER, "select public.set_feature('google', true) as r")).r.enabled === true]);

await check("migration unarchives longterm for both friend and owner", async () => [
  !(await archived(FRIEND)).includes("longterm") && !(await archived(OWNER)).includes("longterm"),
  JSON.stringify({ friend: await archived(FRIEND), owner: await archived(OWNER) })]);
await check("set_tab_archived refuses longterm as invalid", async () => {
  const r = (await as(FRIEND, "select public.set_tab_archived('longterm', true) as r")).r;
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("direct update setting archived_tabs to longterm fails check constraint", async () => [
  (await fails(FRIEND, "update public.settings set archived_tabs = array['longterm'] where user_id = $1", [FRIEND])) === "23514"]);

await check("existing users' chess choice is left alone (not retroactively archived)", async () => [
  !(await archived(FRIEND)).includes("chess") && !ownerBeforeArchived.includes("chess") && !(await archived(OWNER)).includes("chess")]);
await check("a new user provisioned after the migration starts with chess and owner-only tabs archived", async () => {
  await db.query("insert into auth.users (id, email) values ($1, 'later@example.com')", [LATER]);
  await db.query("select public.provision_user($1)", [LATER]);
  const a = await archived(LATER);
  return [["chess", "talos", "learning", "behavioral"].every((t) => a.includes(t)), JSON.stringify(a)];
});
await check("the new user can unarchive and re-archive chess", async () => {
  const u = (await as(LATER, "select public.set_tab_archived('chess', false) as r")).r;
  const afterUnarchive = await archived(LATER);
  const a = (await as(LATER, "select public.set_tab_archived('chess', true) as r")).r;
  const afterArchive = await archived(LATER);
  return [
    u.status === "saved" && !afterUnarchive.includes("chess") && a.status === "saved" && afterArchive.includes("chess"),
    JSON.stringify({ u, a, afterUnarchive, afterArchive }),
  ];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
