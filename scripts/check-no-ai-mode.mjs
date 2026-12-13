// Checks 20261213170000_no_ai_mode on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-no-ai-mode.mjs
//
// A user can't switch their own AI back on by any route; the owner can switch theirs off and on;
// the owner's own can't be switched off; an invite with AI off carries to the account made from
// it; api_budget says whether AI is on. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213170000_no_ai_mode.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const INVITED = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const PLAIN = "0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await applyMigrations(db, { from: MIGRATION });

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${sub ? "authenticated" : "service_role"}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role: "authenticated" } : { role: "service_role" })]);
    return (await tx.query(sql, params)).rows[0];
  });
}
const fails = (sub, sql, params) => as(sub, sql, params).then(() => null, (e) => e.code ?? e.message);
const aiOn = async (user) => (await db.query("select ai_enabled from public.account_access where user_id = $1", [user])).rows[0]?.ai_enabled ?? true;
const budgetAi = async (sub, user = null) => (await as(sub, "select public.api_budget($1) as b", [user])).b.ai_enabled;

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("an existing user starts with AI on, and api_budget says so", async () => [await aiOn(FRIEND) && await budgetAi(FRIEND) === true]);
await check("the owner switches a user's AI off", async () => {
  await as(OWNER, "select public.set_user_ai($1, false) as r", [FRIEND]);
  return [!(await aiOn(FRIEND)) && await budgetAi(FRIEND) === false && await budgetAi(OWNER, FRIEND) === false];
});
await check("the user can't switch it back on through set_user_ai", async () => [
  (await fails(FRIEND, "select public.set_user_ai($1, true) as r", [FRIEND])) === "42501" && !(await aiOn(FRIEND))]);
await check("nor by writing account_access", async () => {
  const update = await fails(FRIEND, "update public.account_access set ai_enabled = true where user_id = $1", [FRIEND]);
  const del = await fails(FRIEND, "delete from public.account_access where user_id = $1", [FRIEND]);
  return [update !== null && del !== null && !(await aiOn(FRIEND)), JSON.stringify({ update, del })];
});
await check("nor through set_feature", async () => {
  const r = await as(FRIEND, "select public.set_feature('ai', true) as r").then((x) => x.r, (e) => e.code);
  return [!(await aiOn(FRIEND)), JSON.stringify(r)];
});
await check("the owner switches it back on", async () => {
  await as(OWNER, "select public.set_user_ai($1, true) as r", [FRIEND]);
  return [await aiOn(FRIEND) && await budgetAi(FRIEND) === true];
});
await check("the owner's own AI can't be switched off", async () => [
  (await fails(OWNER, "select public.set_user_ai($1, false) as r", [OWNER])) === "42501"
  && (await fails(null, "insert into public.account_access (user_id, ai_enabled) values ($1, false)", [OWNER])) === "42501"
  && await budgetAi(OWNER) === true]);
await check("an invite with AI off carries to the account made from it", async () => {
  const r = (await as(OWNER, "select public.add_invite('Invited@Example.com', false) as r")).r;
  await db.query("insert into auth.users (id, email) values ($1, 'invited@example.com')", [INVITED]);
  return [r.status === "saved" && r.row.ai_enabled === false && !(await aiOn(INVITED)) && await budgetAi(INVITED) === false, JSON.stringify(r)];
});
await check("an invite left on gives an account with AI on and no access row", async () => {
  const r = (await as(OWNER, "select public.add_invite('plain@example.com') as r")).r;
  await db.query("insert into auth.users (id, email) values ($1, 'plain@example.com')", [PLAIN]);
  const rows = (await db.query("select count(*)::int as n from public.account_access where user_id = $1", [PLAIN])).rows[0].n;
  return [r.row.ai_enabled === true && rows === 0 && await budgetAi(PLAIN) === true];
});
await check("a user can't invite, with or without AI", async () => [
  (await as(FRIEND, "select public.add_invite('x@example.com', true) as r")).r.status === "refused"]);
await check("quick_log_redirect is an onboarding event a user can log", async () => [
  (await fails(FRIEND, "select public.log_onboarding_event('quick_log_redirect', '{\"tab\":\"runs\"}')")) === null]);

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
