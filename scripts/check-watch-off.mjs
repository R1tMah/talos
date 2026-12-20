// Checks 20261220100000_watch_off on a local PGlite copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-watch-off.mjs
//
// A user with two Watch sources (one hidden) before the migration. After it:
//   - their Watch is on (watch_off_at null: no backfill) and their sources are as they were;
//   - set_watch_on(false) turns it off and logs it, and leaves every source row exactly as it was;
//   - set_watch_on(true) brings it back with the same sources, the hidden one still hidden;
//   - a repeat says unchanged and logs nothing;
//   - another user can't see or change the first one's switch.
// Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261220100000_watch_off.sql";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const OTHER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
for (const [id, email] of [[FRIEND, "friend@example.com"], [OTHER, "other@example.com"]]) {
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  await db.query("select public.provision_user($1)", [id]);
}
await db.query(
  `insert into public.watch_sources (user_id, kind, title, enabled, config, every_minutes, position) values
   ($1, 'weather', 'Home weather', true, '{"place":"Boston"}', 30, 1),
   ($1, 'headlines', 'Tech', false, '{"hn":true,"feeds":[],"limit":15}', 60, 2)`,
  [FRIEND],
);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows[0];
  });
}
const sources = async (user) => JSON.stringify((await db.query(
  "select id, kind, title, enabled, config, every_minutes, position, data, fetched_at from public.watch_sources where user_id = $1 order by position", [user])).rows);
const offAt = async (user) => (await db.query("select watch_off_at from public.settings where user_id = $1", [user])).rows[0].watch_off_at;
const actions = async (user) => Number((await db.query("select count(*) n from public.actions where user_id = $1 and table_name = 'settings'", [user])).rows[0].n);

const before = await sources(FRIEND);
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

await check("the migration leaves Watch on and the sources as they were", async () => [
  (await offAt(FRIEND)) === null && (await sources(FRIEND)) === before, before]);
await check("off: watch_off_at set, logged, sources untouched", async () => {
  const n = await actions(FRIEND);
  const r = (await as(FRIEND, "select public.set_watch_on(false) as r")).r;
  const now = await sources(FRIEND);
  return [r.status === "saved" && (await offAt(FRIEND)) !== null && (await actions(FRIEND)) === n + 1 && now === before, JSON.stringify({ r, now })];
});
await check("off again: unchanged, nothing logged", async () => {
  const n = await actions(FRIEND);
  const r = (await as(FRIEND, "select public.set_watch_on(false) as r")).r;
  return [r.status === "unchanged" && (await actions(FRIEND)) === n, JSON.stringify(r)];
});
await check("the other user's switch is theirs alone", async () => {
  const seen = await as(OTHER, "select count(*)::int n from public.settings where watch_off_at is not null");
  const r = (await as(OTHER, "select public.set_watch_on(true) as r")).r;
  return [seen.n === 0 && r.status === "unchanged" && (await offAt(FRIEND)) !== null && (await offAt(OTHER)) === null, JSON.stringify({ seen, r })];
});
await check("on: back with the same sources, the hidden one still hidden", async () => {
  const r = (await as(FRIEND, "select public.set_watch_on(true) as r")).r;
  const now = await sources(FRIEND);
  return [r.status === "saved" && (await offAt(FRIEND)) === null && now === before && JSON.parse(now)[1].enabled === false, JSON.stringify({ r, now })];
});
await check("anon can't call it", async () => {
  const r = (await db.query("select has_function_privilege('anon', 'public.set_watch_on(boolean, text)', 'execute') a, has_function_privilege('authenticated', 'public.set_watch_on(boolean, text)', 'execute') u")).rows[0];
  return [!r.a && r.u, JSON.stringify(r)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
