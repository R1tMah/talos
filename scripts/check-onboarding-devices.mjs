// Checks 20261213120000_onboarding_devices on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-onboarding-devices.mjs
//
// One user records the device onboarding started on, ticks checklist items from two devices,
// and dismisses the card; a second user's row must not move. Exits 1 if any check fails.

import { localDb } from "./db-local/localDb.mjs";

const A = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const B = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await localDb();
await db.query("insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')", [A, B]);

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

await check("a new user starts with no device, nothing ticked, not dismissed", async () => {
  const r = await row(A);
  return [r.started_on === null && r.checklist_done.length === 0 && r.checklist_dismissed_at === null, JSON.stringify(r)];
});
await check("the first device is recorded", async () => {
  const r = await update(A, { started_on: "phone" });
  return [r.status === "saved" && r.row.started_on === "phone", JSON.stringify(r)];
});
await check("a later device doesn't replace it", async () => {
  const r = await update(A, { started_on: "computer" });
  return [r.status === "saved" && r.row.started_on === "phone", JSON.stringify(r)];
});
await check("an unknown device is refused by the table", async () => {
  const e = await update(A, { started_on: "toaster" }).then(() => null, (e) => e.message);
  // started_on is already set, so coalesce keeps it: try on B, who has none.
  const e2 = await update(B, { started_on: "toaster" }).then(() => null, (e) => e.message);
  return [e === null && /check/.test(e2 ?? ""), `${e} / ${e2}`];
});
await check("ticks add up across devices, without repeats", async () => {
  await update(A, { checklist_tick: ["home_screen", "notifications"] });
  const r = await update(A, { checklist_tick: ["connector", "home_screen"] });
  return [JSON.stringify(r.row.checklist_done) === JSON.stringify(["connector", "home_screen", "notifications"]), JSON.stringify(r.row.checklist_done)];
});
await check("an unknown item is refused", async () => {
  const r = await update(A, { checklist_tick: ["laundry"] });
  return [r.status === "invalid" && (await row(A)).checklist_done.length === 3, JSON.stringify(r)];
});
await check("ticks must be a list", async () => [(await update(A, { checklist_tick: "connector" })).status === "invalid"]);
await check("dismissing stamps the time once", async () => {
  const first = (await update(A, { checklist_dismissed: true })).row.checklist_dismissed_at;
  // Back-dated, so a second stamp would show even within one clock tick.
  await db.query("update public.onboarding set checklist_dismissed_at = '2026-01-01T00:00:00Z' where user_id = $1", [A]);
  const again = (await update(A, { checklist_dismissed: true })).row.checklist_dismissed_at;
  return [first && String(again).startsWith("2026-01-01"), `${first} ${again}`];
});
await check("undismissing clears it", async () => [(await update(A, { checklist_dismissed: false })).row.checklist_dismissed_at === null]);
await check("dismissed must be a boolean", async () => [(await update(A, { checklist_dismissed: "yes" })).status === "invalid"]);
await check("other changes leave the device fields alone", async () => {
  const r = await update(A, { step: "tabs" });
  return [r.row.started_on === "phone" && r.row.checklist_done.length === 3 && r.row.step === "tabs", JSON.stringify(r.row)];
});
await check("the earlier keys still work", async () => {
  const r = await update(A, { nudge_hour: 21, banner: "shown", tabs: ["nutrition"], path: "chat" });
  return [r.status === "saved" && r.row.nudge_hour === 21 && r.row.banner === "shown", JSON.stringify(r)];
});
await check("an unknown key is still refused", async () => [(await update(A, { colour: "blue" })).status === "invalid"]);
await check("the other user's row didn't move", async () => {
  const r = await row(B);
  return [r.started_on === null && r.checklist_done.length === 0 && r.step === "season", JSON.stringify(r)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
