// Checks 20261213160000_learning_behavioral_owner_only on a local copy of the schema: no
// production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-learning-behavioral-owner-only.mjs
//
// A beta user has Learning and Behavioral Mocks on, a curriculum and a mock before the migration;
// after it, both tabs are archived for them and stay archived by any route, they can't start a
// curriculum or a mock, their old rows stay, a user who signs up afterwards starts with both
// archived, and the owner keeps all of it. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213160000_learning_behavioral_owner_only.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const LATER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const TABS = ["talos", "learning", "behavioral"];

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
const hasAll = async (user) => {
  const a = (await archived(user)) ?? [];
  return TABS.every((t) => a.includes(t));
};
const curriculum = "insert into public.curriculums (topic, cadence) values ('Kafka', '{1,3}') returning id";
const mock = "insert into public.mock_sessions (role) values ('SWE') returning id";

// Before: the friend unarchives both (as onboarding could) and starts a curriculum and a mock.
await as(FRIEND, "select public.set_tab_archived('learning', false) as r");
await as(FRIEND, "select public.set_tab_archived('behavioral', false) as r");
const beforeArchived = await archived(FRIEND);
const beforeCurriculum = await as(FRIEND, curriculum);
const beforeMock = await as(FRIEND, mock);
await as(OWNER, "select public.set_tab_archived('journal', true) as r");
await as(OWNER, "select public.set_tab_archived('learning', false) as r");
await as(OWNER, "select public.set_tab_archived('behavioral', false) as r");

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

await check("before the migration a beta user had both on, a curriculum and a mock", async () => [
  !beforeArchived.includes("learning") && !beforeArchived.includes("behavioral") && beforeCurriculum?.id && beforeMock?.id, JSON.stringify(beforeArchived)]);
await check("the backfill archives both for them (and talos stays archived)", async () => [await hasAll(FRIEND), JSON.stringify(await archived(FRIEND))]);
await check("the owner's tabs are untouched", async () => {
  const a = await archived(OWNER);
  return [!TABS.some((t) => a.includes(t)) && a.includes("journal"), JSON.stringify(a)];
});
await check("their old curriculum and mock are still there (soft delete only)", async () => {
  const c = (await db.query("select count(*)::int as n from public.curriculums where user_id = $1 and deleted_at is null", [FRIEND])).rows[0].n;
  const m = (await db.query("select count(*)::int as n from public.mock_sessions where user_id = $1 and deleted_at is null", [FRIEND])).rows[0].n;
  return [c === 1 && m === 1, JSON.stringify({ c, m })];
});
for (const tab of ["learning", "behavioral", "talos"]) {
  await check(`set_tab_archived refuses to unarchive ${tab} for them`, async () => {
    const r = (await as(FRIEND, `select public.set_tab_archived('${tab}', false) as r`)).r;
    return [r.status === "refused" && (await hasAll(FRIEND)), JSON.stringify(r)];
  });
}
await check("archiving one again is a no-op", async () => [(await as(FRIEND, "select public.set_tab_archived('learning', true) as r")).r.status === "unchanged"]);
await check("they still archive and unarchive other tabs", async () => {
  const a = (await as(FRIEND, "select public.set_tab_archived('runs', true) as r")).r;
  const b = (await as(FRIEND, "select public.set_tab_archived('runs', false) as r")).r;
  return [a.status === "saved" && b.status === "saved" && (await hasAll(FRIEND)), JSON.stringify(await archived(FRIEND))];
});
await check("not even the service key takes them out of their archived tabs", async () => {
  await as(null, "update public.settings set archived_tabs = '{}' where user_id = $1", [FRIEND]);
  return [await hasAll(FRIEND), JSON.stringify(await archived(FRIEND))];
});
await check("they can't start a curriculum", async () => [(await fails(FRIEND, curriculum)) === "42501"]);
await check("they can't start a mock", async () => [(await fails(FRIEND, mock)) === "42501"]);
await check("their old curriculum and mock can still be deleted", async () => [
  (await fails(FRIEND, "update public.curriculums set deleted_at = now() where id = $1", [beforeCurriculum.id])) === null
  && (await fails(FRIEND, "update public.mock_sessions set deleted_at = now() where id = $1", [beforeMock.id])) === null]);
await check("a user who signs up afterwards starts with all three archived", async () => {
  await db.query("insert into auth.users (id, email) values ($1, 'later@example.com')", [LATER]);
  await db.query("select public.provision_user($1)", [LATER]);
  return [await hasAll(LATER), JSON.stringify(await archived(LATER))];
});
await check("the owner starts a curriculum and a mock", async () => [(await as(OWNER, curriculum))?.id && (await as(OWNER, mock))?.id]);
for (const tab of ["learning", "behavioral"]) {
  await check(`the owner archives and unarchives ${tab}`, async () => {
    const a = (await as(OWNER, `select public.set_tab_archived('${tab}', true) as r`)).r;
    const b = (await as(OWNER, `select public.set_tab_archived('${tab}', false) as r`)).r;
    return [a.status === "saved" && b.status === "saved" && !(await archived(OWNER)).includes(tab), JSON.stringify({ a: a.status, b: b.status })];
  });
}

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
