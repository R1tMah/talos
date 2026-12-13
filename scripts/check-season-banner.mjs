// Checks 20261213230000_season_banner on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/tmp/pg node scripts/check-season-banner.mjs
//
// Verifies:
// - An in-flight user at step = 'season' before the migration stays valid after it.
// - A new user starts at 'intent' with season_banner_dismissed_at = null.
// - update_onboarding accepts season_banner_dismissed true/false, refuses non-boolean.
// - 'season_banner', 'season_created', and 'season_written' are all accepted by onboarding_events.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213230000_season_banner.sql";
const IN_FLIGHT = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const USER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'inflight@example.com')", [IN_FLIGHT]);
await db.query("update public.onboarding set step = 'season' where user_id = $1", [IN_FLIGHT]);
await applyMigrations(db, { from: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'user@example.com')", [USER]);

async function as(sub, fn) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return fn(tx);
  });
}

const update = async (sub, changes) => (await as(sub, (tx) => tx.query("select public.update_onboarding($1) as r", [JSON.stringify(changes)]))).rows[0].r;
const row = async (sub) => (await db.query("select * from public.onboarding where user_id = $1", [sub])).rows[0];

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: e.message });
  }
}

await check("in-flight row at step = 'season' stays valid and untouched", async () => {
  const r = await row(IN_FLIGHT);
  return [r.step === "season" && r.season_banner_dismissed_at === null, JSON.stringify(r)];
});

await check("new user starts at intent with season_banner_dismissed_at = null", async () => {
  const r = await row(USER);
  return [r.step === "intent" && r.season_banner_dismissed_at === null, JSON.stringify(r)];
});

await check("update_onboarding keeps 'season' valid and moves in-flight row to 'tabs'", async () => {
  const r = await update(IN_FLIGHT, { step: "tabs" });
  return [r.status === "saved" && r.row.step === "tabs", JSON.stringify(r)];
});

await check("update_onboarding stamps season_banner_dismissed_at when dismissed and clears on false", async () => {
  const a = await update(USER, { season_banner_dismissed: true });
  const ts = a.row.season_banner_dismissed_at;
  const b = await update(USER, { season_banner_dismissed: true });
  const c = await update(USER, { season_banner_dismissed: false });
  return [a.status === "saved" && !!ts && b.row.season_banner_dismissed_at === ts && c.row.season_banner_dismissed_at === null, JSON.stringify({ a, b, c })];
});

await check("non-boolean season_banner_dismissed is refused", async () => {
  const r = await update(USER, { season_banner_dismissed: "yes" });
  return [r.status === "invalid", JSON.stringify(r)];
});

await check("season_banner, season_created, and season_written events log cleanly", async () => {
  for (const [name, val] of [
    ["season_banner", '{"action": "dismissed"}'],
    ["season_created", '{"goals": 3}'],
    ["season_written", '{"goals": 3, "opening_note": true, "characters": 42}'],
  ]) {
    await as(USER, (tx) => tx.query("select public.log_onboarding_event($1, $2::jsonb)", [name, val]));
  }
  const r = await db.query("select count(*)::int as n from public.onboarding_events where user_id = $1 and name in ('season_banner', 'season_created', 'season_written')", [USER]);
  return [r.rows[0].n === 3, JSON.stringify(r.rows[0])];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
