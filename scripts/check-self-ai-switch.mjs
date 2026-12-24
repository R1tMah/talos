// Checks 20261224100000_self_ai_switch on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-self-ai-switch.mjs
//
// A user turns their own AI off and on with set_my_ai, each change logged; it never reaches
// another user's row; the owner's own is refused; the owner's switch sees the same value and
// still works. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261224100000_self_ai_switch.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const OTHER = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com'), ($2, 'other@example.com')", [FRIEND, OTHER]);
await applyMigrations(db, { from: MIGRATION });

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows[0];
  });
}
const fails = (sub, sql, params) => as(sub, sql, params).then(() => null, (e) => e.code ?? e.message);
const setMine = async (sub, on) => (await as(sub, "select public.set_my_ai($1) as r", [on])).r;
const row = async (user) => (await db.query("select * from public.account_access where user_id = $1", [user])).rows[0] ?? null;
const aiOn = async (user) => (await row(user))?.ai_enabled ?? true;
const logged = async (user) => (await db.query(
  "select before, after, row_id from public.actions where user_id = $1 and table_name = 'account_access' order by created_at, id", [user])).rows;
const ownerSees = async (user) => (await as(OWNER, "select public.api_budget($1) as b", [user])).b.ai_enabled;

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("turning on with no row changes nothing and makes no row", async () => {
  const r = await setMine(FRIEND, true);
  return [r.status === "unchanged" && (await row(FRIEND)) === null && (await logged(FRIEND)).length === 0, JSON.stringify(r)];
});
await check("a user with no row turns their AI off: the row is made and the change logged", async () => {
  const r = await setMine(FRIEND, false);
  const log = await logged(FRIEND);
  return [r.status === "saved" && r.on === false && !(await aiOn(FRIEND)) && log.length === 1
    && log[0].before.ai_enabled === true && log[0].after.ai_enabled === false && log[0].row_id === null, JSON.stringify({ r, log })];
});
await check("the owner's Users view sees it off", async () => [await ownerSees(FRIEND) === false]);
await check("the same again is unchanged and not logged", async () => {
  const r = await setMine(FRIEND, false);
  return [r.status === "unchanged" && (await logged(FRIEND)).length === 1];
});
await check("the user turns it back on (what Undo calls), logged", async () => {
  const r = await setMine(FRIEND, true);
  const log = await logged(FRIEND);
  return [r.status === "saved" && await aiOn(FRIEND) && await ownerSees(FRIEND) === true && log.length === 2
    && log[1].before.ai_enabled === false && log[1].after.ai_enabled === true, JSON.stringify(log)];
});
await check("it never touches another user's row", async () => {
  await setMine(FRIEND, false);
  return [(await row(OTHER)) === null && (await logged(OTHER)).length === 0];
});
await check("a user still can't write account_access directly, theirs or another's", async () => {
  const mine = await fails(FRIEND, "update public.account_access set ai_enabled = true where user_id = $1", [FRIEND]);
  const theirs = await fails(FRIEND, "insert into public.account_access (user_id, ai_enabled) values ($1, false)", [OTHER]);
  return [mine !== null && theirs !== null && !(await aiOn(FRIEND)) && (await row(OTHER)) === null, JSON.stringify({ mine, theirs })];
});
await check("nor through the owner's set_user_ai", async () => [
  (await fails(FRIEND, "select public.set_user_ai($1, false)", [OTHER])) === "42501" && (await row(OTHER)) === null]);
await check("the user's choice leaves the rest of their row alone", async () => {
  await as(OWNER, "select public.set_account_disabled($1, true, 'paused')", [FRIEND]);
  await setMine(FRIEND, true);
  const r = await row(FRIEND);
  const ok = r.ai_enabled === true && r.disabled_at !== null && r.reason === "paused";
  await as(OWNER, "select public.set_account_disabled($1, false)", [FRIEND]);
  return [ok, JSON.stringify(r)];
});
await check("the owner's switch still works on the same value", async () => {
  await as(OWNER, "select public.set_user_ai($1, false)", [FRIEND]);
  const off = !(await aiOn(FRIEND));
  const r = await setMine(FRIEND, true);
  return [off && r.status === "saved" && await aiOn(FRIEND), JSON.stringify(r)];
});
await check("the owner's own is refused, and stays on", async () => {
  const r = await setMine(OWNER, false);
  return [r.status === "refused" && (await row(OWNER)) === null && (await logged(OWNER)).length === 0, JSON.stringify(r)];
});
await check("anon can't call it", async () => {
  const code = await db.transaction(async (tx) => {
    await tx.query("set local role anon");
    await tx.query("select public.set_my_ai(false)");
  }).then(() => null, (e) => e.code);
  return [code === "42501", code];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
