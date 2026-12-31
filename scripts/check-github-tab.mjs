// Checks 20261231120000_github_tab on a local PGlite copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-github-tab.mjs
//
// Before the migration nobody can archive 'github'. After it the owner has it shown and archives and
// restores it, alone and through a Home edit; a beta user can't restore it by any route, any write to
// their archived tabs adds it, their other tabs work as before, and a later sign-up starts with it
// archived. Existing rows aren't touched by the migration itself. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261231120000_github_tab.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const LATER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const OWNER_ONLY = ["talos", "learning", "behavioral", "github"];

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
const archived = async (user) => (await db.query("select archived_tabs from public.settings where user_id = $1", [user])).rows[0].archived_tabs;
const setArchived = async (sub, tab, on) => (await as(sub, "select public.set_tab_archived($1, $2) as r", [tab, on])).r;
const saveLayout = (sub, archive, restore) =>
  as(sub, "select public.save_dashboard_layout(array['weight'], '[]'::jsonb, '{}'::uuid[], null, $1, $2) as r", [archive, restore]);

const ownerTried = await setArchived(OWNER, "github", true);
const before = { owner: await archived(OWNER), friend: await archived(FRIEND) };

await applyMigrations(db, { from: MIGRATION });
const after = { owner: await archived(OWNER), friend: await archived(FRIEND) };

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("before the migration github can't be archived", async () => [ownerTried.status === "invalid", JSON.stringify(ownerTried)]);
await check("the migration leaves existing rows alone, so the owner starts with it shown", async () => [
  JSON.stringify(after) === JSON.stringify(before) && !after.owner.includes("github"), JSON.stringify({ before, after })]);

await check("the owner archives and restores it", async () => {
  const a = await setArchived(OWNER, "github", true);
  const hidden = (await archived(OWNER)).includes("github");
  const b = await setArchived(OWNER, "github", false);
  return [a.status === "saved" && hidden && b.status === "saved" && !(await archived(OWNER)).includes("github"), JSON.stringify({ a, b })];
});
await check("the owner archives and restores it in a Home edit", async () => {
  await saveLayout(OWNER, ["github"], []);
  const hidden = (await archived(OWNER)).includes("github");
  await saveLayout(OWNER, [], ["github"]);
  return [hidden && !(await archived(OWNER)).includes("github")];
});
await check("an owner's write to another tab doesn't archive it", async () => {
  await setArchived(OWNER, "runs", true);
  await setArchived(OWNER, "runs", false);
  return [!(await archived(OWNER)).includes("github"), JSON.stringify(await archived(OWNER))];
});

await check("a beta user's next write, to another tab, archives it for them", async () => {
  const r = await setArchived(FRIEND, "runs", true);
  const a = await archived(FRIEND);
  return [r.status === "saved" && a.includes("runs") && OWNER_ONLY.every((t) => a.includes(t)), JSON.stringify({ r, a })];
});
await check("a beta user is refused when they restore it", async () => {
  const r = await setArchived(FRIEND, "github", false);
  return [r.status === "refused" && r.detail === "GitHub is only for the owner." && (await archived(FRIEND)).includes("github"), JSON.stringify(r)];
});
await check("a beta user can't restore it in a Home edit", async () => [
  (await fails(FRIEND, "select public.save_dashboard_layout(array['weight'], '[]'::jsonb, '{}'::uuid[], null, '{}', array['github'])")) !== null
  && (await archived(FRIEND)).includes("github")]);
await check("not even the service key takes it out of their archived tabs", async () => {
  await as(null, "update public.settings set archived_tabs = '{}' where user_id = $1", [FRIEND]);
  const a = await archived(FRIEND);
  return [OWNER_ONLY.every((t) => a.includes(t)), JSON.stringify(a)];
});
for (const tab of ["talos", "learning", "behavioral"]) {
  await check(`a beta user is still refused ${tab}`, async () => {
    const r = await setArchived(FRIEND, tab, false);
    return [r.status === "refused", JSON.stringify(r)];
  });
}
await check("a beta user still archives and restores their own tabs", async () => {
  const seen = [];
  for (const tab of ["weight", "chess", "prep", "contacts", "resume"]) {
    seen.push((await setArchived(FRIEND, tab, true)).status, (await setArchived(FRIEND, tab, false)).status);
  }
  return [seen.every((s) => s === "saved"), JSON.stringify(seen)];
});
await check("a user who signs up afterwards starts with it archived", async () => {
  await db.query("insert into auth.users (id, email) values ($1, 'later@example.com')", [LATER]);
  await db.query("select public.provision_user($1)", [LATER]);
  const a = await archived(LATER);
  return [OWNER_ONLY.every((t) => a.includes(t)), JSON.stringify(a)];
});
await check("an unknown tab is still invalid, and the check still rejects it", async () => [
  (await setArchived(OWNER, "longterm", true)).status === "invalid"
  && (await fails(OWNER, "update public.settings set archived_tabs = array['nope'] where user_id = $1", [OWNER])) === "23514"]);
await check("no session can call the trigger function", async () => {
  const r = (await db.query("select has_function_privilege('authenticated', 'public.settings_owner_only_tabs()', 'execute') as a, has_function_privilege('anon', 'public.settings_owner_only_tabs()', 'execute') as b")).rows[0];
  return [!r.a && !r.b, JSON.stringify(r)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
