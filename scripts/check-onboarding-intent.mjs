// Checks 20261213180000_onboarding_intent on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-onboarding-intent.mjs
//
// Two users exist before the migration, one mid-onboarding and one done: neither may move. A
// user made after it starts at 'intent', saves their answers and moves on to the season; a
// second user's row must not change. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213180000_onboarding_intent.sql";
const MID = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const DONE = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const NEW = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const OTHER = "0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'mid@example.com'), ($2, 'done@example.com')", [MID, DONE]);
await db.query("update public.onboarding set step = 'done', done_at = now() where user_id = $1", [DONE]);
await applyMigrations(db, { from: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'new@example.com'), ($2, 'other@example.com')", [NEW, OTHER]);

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

await check("a user mid-onboarding stays at the season, with no intents", async () => {
  const r = await row(MID);
  return [r.step === "season" && r.intents.length === 0 && r.intent_other === null, JSON.stringify(r)];
});
await check("a user who finished stays done", async () => {
  const r = await row(DONE);
  return [r.step === "done" && r.done_at, JSON.stringify(r)];
});
await check("a new user starts at intent", async () => {
  const r = await row(NEW);
  return [r.step === "intent" && r.intents.length === 0, JSON.stringify(r)];
});
await check("a row made without provisioning starts at intent too (the column default)", async () => {
  const id = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
  await db.query("insert into auth.users (id, email) values ($1, 'e@example.com')", [id]);
  await db.query("delete from public.onboarding where user_id = $1", [id]);
  const r = await update(id, { banner: "shown" });
  return [r.row.step === "intent", JSON.stringify(r)];
});
await check("the answers save, sorted and without repeats, with the typed text trimmed", async () => {
  const r = await update(NEW, { intents: ["job", "shape", "other", "job"], intent_other: "  learn piano  " });
  return [r.status === "saved" && JSON.stringify(r.row.intents) === '["job","other","shape"]' && r.row.intent_other === "learn piano", JSON.stringify(r)];
});
await check("blank text stores null", async () => {
  const r = await update(NEW, { intent_other: "   " });
  return [r.row.intent_other === null, JSON.stringify(r)];
});
await check("no answers is refused", async () => {
  const r = await update(NEW, { intents: [] });
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("an unknown answer is refused", async () => {
  const r = await update(NEW, { intents: ["shape", "fame"] });
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("text that isn't a string is refused", async () => {
  const r = await update(NEW, { intent_other: 5 });
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("over 500 characters is refused by the table", async () =>
  [/check/.test(await update(NEW, { intent_other: "x".repeat(501) }).then(() => "", (e) => e.message))]);
await check("the refusals left the answers as they were", async () => {
  const r = await row(NEW);
  return [JSON.stringify(r.intents) === '["job","other","shape"]', JSON.stringify(r)];
});
await check("intent moves on to season, and back", async () => {
  const a = await update(NEW, { step: "season" });
  const b = await update(NEW, { step: "intent" });
  return [a.row.step === "season" && b.row.step === "intent" && b.row.intents.length === 3, JSON.stringify(b)];
});
await check("intent_chosen is an event name", async () => {
  await as(NEW, (tx) => tx.query(`select public.log_onboarding_event('intent_chosen', '{"intents": ["shape"], "other_text": false}')`));
  const r = await db.query("select count(*)::int as n from public.onboarding_events where name = 'intent_chosen' and user_id = $1", [NEW]);
  return [r.rows[0].n === 1];
});
await check("an unknown event name is still refused", async () =>
  [/check/.test(await as(NEW, (tx) => tx.query("select public.log_onboarding_event('nope')")).then(() => "", (e) => e.message))]);
await check("the other new user's row didn't move", async () => {
  const r = await row(OTHER);
  return [r.step === "intent" && r.intents.length === 0 && r.intent_other === null, JSON.stringify(r)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
