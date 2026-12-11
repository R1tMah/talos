// Checks 20261213110000_plaid_owner_only on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-plaid-owner-only.mjs
//
// A beta user turns plaid on before the migration; after it, theirs is off and can't come back
// on by any route, while the owner's stays on and Google stays the user's own. Exits 1 if any
// check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213110000_plaid_owner_only.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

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
const plaidOn = async (user) => (await db.query("select enabled from public.user_features where user_id = $1 and feature = 'plaid'", [user])).rows[0]?.enabled;

const before = (await as(FRIEND, "select public.set_feature('plaid', true) as r")).r;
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

await check("before the migration a beta user could turn plaid on", async () => [before.status === "saved" && before.enabled === true, JSON.stringify(before)]);
await check("the migration turns it off", async () => [(await plaidOn(FRIEND)) === false]);
await check("the owner's plaid stays on", async () => [(await plaidOn(OWNER)) === true]);
await check("set_feature refuses plaid for a beta user", async () => {
  const r = (await as(FRIEND, "select public.set_feature('plaid', true) as r")).r;
  return [r.status === "refused" && (await plaidOn(FRIEND)) === false, JSON.stringify(r)];
});
await check("they can still switch it off (a no-op)", async () => [(await as(FRIEND, "select public.set_feature('plaid', false) as r")).r.status === "saved"]);
await check("not even the service key turns it on for them", async () => [
  (await fails(null, "update public.user_features set enabled = true where user_id = $1 and feature = 'plaid'", [FRIEND])) === "42501"]);
await check("Google is still theirs to turn on", async () => [(await as(FRIEND, "select public.set_feature('google', true) as r")).r.status === "saved"]);
await check("the owner turns plaid off and on", async () => [
  (await as(OWNER, "select public.set_feature('plaid', false) as r")).r.enabled === false
  && (await as(OWNER, "select public.set_feature('plaid', true) as r")).r.enabled === true]);

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
