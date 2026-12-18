// Checks 20261218110000_season_skipped_event on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/tmp/pg node scripts/check-season-skipped.mjs
//
// Verifies:
// - 'season_skipped' is refused before the migration and logs after it.
// - Every name the check accepted before still logs.
// - A name outside the list is still refused.
// - Events logged before the migration are kept.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261218110000_season_skipped_event.sql";
const USER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const OLD_NAMES = [
  "install_page_viewed", "signed_up", "intent_chosen", "season_created", "season_written",
  "season_banner", "tabs_set", "first_log", "notifications", "second_path_banner", "quick_log_redirect",
];

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'user@example.com')", [USER]);

async function as(sub, fn) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return fn(tx);
  });
}
const log = (name) => as(USER, (tx) => tx.query("select public.log_onboarding_event($1, $2::jsonb)", [name, '{"from": "season_intro"}']));
const refused = async (name) => {
  try {
    await log(name);
    return false;
  } catch (e) {
    return /onboarding_events_name_check/.test(e.message);
  }
};
const count = async () => (await db.query("select count(*)::int as n from public.onboarding_events where user_id = $1", [USER])).rows[0].n;

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: e.message });
  }
}

// Before: the guard this migration lifts, so the "after" checks can't pass by accident.
await check("before the migration, season_skipped is refused", async () => [await refused("season_skipped"), ""]);
await log("season_created");

await applyMigrations(db, { from: MIGRATION });

await check("season_skipped logs", async () => {
  await log("season_skipped");
  const r = await db.query("select value from public.onboarding_events where user_id = $1 and name = 'season_skipped'", [USER]);
  return [r.rows.length === 1 && r.rows[0].value.from === "season_intro", JSON.stringify(r.rows)];
});

await check("every name accepted before still logs", async () => {
  const bad = [];
  for (const name of OLD_NAMES) {
    try {
      await log(name);
    } catch (e) {
      bad.push(`${name}: ${e.message}`);
    }
  }
  return [bad.length === 0, bad.join("; ")];
});

await check("an unknown name is still refused", async () => {
  const before = await count();
  const ok = (await refused("season_skiped")) && (await refused("")) && (await count()) === before;
  return [ok, ""];
});

await check("events logged before the migration are kept", async () => {
  const r = await db.query("select count(*)::int as n from public.onboarding_events where user_id = $1 and name = 'season_created'", [USER]);
  return [r.rows[0].n === 2, JSON.stringify(r.rows[0])];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
