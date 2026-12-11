// Checks 20261212170000_onboarding on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-onboarding.mjs
//
// Two users who existed before the migration (one with an entry, one without), then two who
// sign up after it. One new user walks every onboarding step; the other's and the owner's rows
// must not move. Then the invite list: the signed-out check, the auth hook that refuses an
// email with no invite, and who may read or change the list. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const ONBOARDING = "20261212170000_onboarding.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const USED = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e"; // existed before, with an entry
const IDLE = "0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d"; // existed before, nothing logged
const A = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a"; // signs up after, walks onboarding
const B = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b"; // signs up after, stays put

const db = await openLocalDb();
await applyMigrations(db, { to: ONBOARDING });
await db.query("insert into auth.users (id, email) values ($1, 'used@example.com'), ($2, 'idle@example.com')", [USED, IDLE]);
await db.query("insert into public.weights (user_id, logical_date, weight_lb) values ($1, '2026-12-01', 180)", [USED]);
// The owner is done for being the owner, not for the entries the earlier migrations seeded.
for (const t of ["weights", "food_log", "leetcode_log", "runs", "applications", "callbacks", "notes", "spending", "subscriptions", "life_experiences", "workout_log"]) {
  await db.query(`update public.${t} set deleted_at = now() where user_id = $1 and deleted_at is null`, [OWNER]);
}
await applyMigrations(db, { from: ONBOARDING });
await db.query("insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')", [A, B]);

// Runs fn in its own transaction as a signed-in user, signed out (sub null, role anon), or
// another role.
async function as(sub, fn, role = sub ? "authenticated" : "anon") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = [], role) => (await as(sub, (tx) => tx.query(sql, params), role)).rows[0];
const fails = (sub, sql, params = [], role) => as(sub, (tx) => tx.query(sql, params), role).then(() => null, (e) => e.code ?? e.message);
const rowOf = async (user) => (await db.query("select * from public.onboarding where user_id = $1", [user])).rows[0];
const change = async (sub, changes) => (await one(sub, "select public.update_onboarding($1) as r", [changes])).r;

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

// ---- Backfill and provisioning --------------------------------------------------------------
await check("the owner is done", async () => {
  const r = await rowOf(OWNER);
  return [r?.step === "done" && r.done_at, JSON.stringify(r)];
});
await check("a user from before with an entry is done", async () => [(await rowOf(USED))?.step === "done"]);
await check("a user from before with nothing logged starts at the season", async () => [(await rowOf(IDLE))?.step === "season"]);
await check("a new sign-up gets a row at the season step", async () => {
  const [a, b] = [await rowOf(A), await rowOf(B)];
  return [a?.step === "season" && b?.step === "season" && a.banner === "unseen" && a.tabs.length === 0 && !a.done_at, JSON.stringify(a)];
});
const ownerBefore = JSON.stringify(await rowOf(OWNER));
const bBefore = JSON.stringify(await rowOf(B));

// ---- One user walks through ---------------------------------------------------------------
await check("a user reads only their own onboarding row", async () => {
  const rows = (await as(A, (tx) => tx.query("select user_id from public.onboarding"))).rows;
  return [rows.length === 1 && rows[0].user_id === A, JSON.stringify(rows)];
});
await check("tabs and the next step save", async () => {
  const r = await change(A, { tabs: ["nutrition", "leetcode"], step: "tabs" });
  return [r.status === "saved" && r.row.step === "tabs" && r.row.tabs.join() === "nutrition,leetcode", JSON.stringify(r)];
});
await check("the path saves", async () => [(await change(A, { step: "first_log", path: "connector" })).row.path === "connector"]);
await check("the first log moves on to notifications and stamps when", async () => {
  const r = (await one(A, "select public.record_first_log('chat') as r")).r;
  return [r.row.step === "notifications" && r.row.path === "chat" && r.row.first_log_at, JSON.stringify(r)];
});
await check("a second first log keeps the first time", async () => {
  const before = (await rowOf(A)).first_log_at.getTime();
  await one(A, "select public.record_first_log('connector')");
  return [(await rowOf(A)).first_log_at.getTime() === before];
});
await check("the nudge hour saves, and null turns it off", async () => {
  const on = (await change(A, { nudge_hour: 21 })).row.nudge_hour;
  const off = (await change(A, { nudge_hour: null })).row.nudge_hour;
  await change(A, { nudge_hour: 20 });
  return [on === 21 && off === null, `${on} ${off}`];
});
await check("done stamps done_at", async () => {
  const r = (await change(A, { step: "done" })).row;
  return [r.step === "done" && r.done_at && r.nudge_hour === 20, JSON.stringify(r)];
});
await check("a first log after done doesn't reopen onboarding", async () => {
  await one(A, "select public.record_first_log('chat')");
  return [(await rowOf(A)).step === "done"];
});
await check("the banner saves", async () => [(await change(A, { banner: "dismissed" })).row.banner === "dismissed"]);

await check("the other new user's row didn't move", async () => [JSON.stringify(await rowOf(B)) === bBefore]);
await check("the owner's row didn't move", async () => [JSON.stringify(await rowOf(OWNER)) === ownerBefore]);
await check("a user can't change someone else's row directly", async () => {
  const n = (await as(A, (tx) => tx.query("update public.onboarding set step = 'done' where user_id = $1", [B]))).affectedRows;
  return [n === 0 && (await rowOf(B)).step === "season", `${n}`];
});
await check("a user can't give their row to someone else", async () =>
  [(await fails(A, "update public.onboarding set user_id = $1", [B])) === "42501"]);
await check("an unknown field is refused", async () => [(await change(A, { user_id: B })).status === "invalid"]);
await check("a bad step is refused", async () => [(await fails(A, "select public.update_onboarding('{\"step\": \"install\"}')")) === "23514"]);
await check("tabs that aren't tab keys are refused", async () => [(await change(A, { tabs: ["ok", "Bad Key"] })).status === "invalid"]);
await check("a nudge hour out of range is refused", async () => [(await fails(A, "select public.update_onboarding('{\"nudge_hour\": 24}')")) === "23514"]);
await check("signed out can't touch onboarding", async () => [(await fails(null, "select public.update_onboarding('{\"step\": \"done\"}')")) === "42501"]);

// ---- Events ---------------------------------------------------------------------------------
await check("signed out can log install_page_viewed", async () =>
  [(await fails(null, "select public.log_onboarding_event('install_page_viewed', '{\"device\": \"ios-safari\"}')")) === null]);
await check("signed out can't log any other event", async () =>
  [(await fails(null, "select public.log_onboarding_event('signed_up', null)")) === "42501"]);
await check("a user's event is theirs", async () => {
  await one(A, "select public.log_onboarding_event('tabs_set', '{\"tabs\": [\"nutrition\"]}')");
  const r = (await db.query("select user_id from public.onboarding_events where name = 'tabs_set'")).rows;
  return [r.length === 1 && r[0].user_id === A];
});
await check("a user can't log an event as someone else", async () =>
  [(await fails(A, "insert into public.onboarding_events (user_id, name) values ($1, 'first_log')", [B])) === "42501"]);
await check("a user can't read events, even their own", async () =>
  [(await as(A, (tx) => tx.query("select * from public.onboarding_events"))).rows.length === 0]);
await check("the owner reads every event", async () =>
  [(await as(OWNER, (tx) => tx.query("select * from public.onboarding_events"))).rows.length === 2]);
await check("a big event value is refused", async () =>
  [(await fails(A, "select public.log_onboarding_event('first_log', $1)", [{ x: "y".repeat(3000) }])) === "23514"]);

// ---- Invites --------------------------------------------------------------------------------
const invite = async (sub, email) => (await one(sub, "select public.add_invite($1) as r", [email])).r;
const checkInvite = async (email, code = null) => (await one(null, "select public.check_invite($1, $2) as r", [email, code])).r;
const hook = async (email) => (await one(null, "select public.before_user_created($1) as r", [{ user: { email } }], "supabase_auth_admin")).r;

await check("the owner invites an email", async () => {
  const r = await invite(OWNER, "  Friend@Example.com ");
  return [r.status === "saved" && r.row.email === "friend@example.com" && /^[0-9A-F]{10}$/.test(r.row.code), JSON.stringify(r)];
});
await check("inviting the same email again changes nothing", async () => [(await invite(OWNER, "friend@example.com")).status === "unchanged"]);
await check("a malformed email isn't invited", async () => [(await invite(OWNER, "not an email")).status === "invalid"]);
await check("anyone else can't invite", async () => [(await invite(A, "pal@example.com")).status === "refused"]);
await check("anyone else can't insert an invite directly", async () =>
  [(await fails(A, "insert into public.invites (email) values ('pal@example.com')")) === "42501"]);
await check("anyone else can't read the list", async () => [(await as(A, (tx) => tx.query("select * from public.invites"))).rows.length === 0]);
await check("signed out can't read the list", async () => [(await fails(null, "select * from public.invites")) === "42501"]);

await check("an invited email is invited, in any case", async () => [(await checkInvite("FRIEND@example.com")) === "invited"]);
await check("an email with an account is invited (the screen signs in too)", async () => [(await checkInvite("b@example.com")) === "invited"]);
await check("an email with neither isn't", async () => [(await checkInvite("stranger@example.com")) === "not_invited"]);
await check("a wrong code doesn't help", async () => [(await checkInvite("stranger@example.com", "NOPE")) === "not_invited"]);
await check("a code moves its invite to the typed email", async () => {
  const code = (await invite(OWNER, "old-address@example.com")).row.code;
  const r = await checkInvite("new-address@example.com", code.toLowerCase());
  const moved = await checkInvite("old-address@example.com");
  return [r === "invited" && moved === "not_invited", `${r} ${moved}`];
});

await check("the hook refuses an email with no invite", async () => {
  const r = await hook("stranger@example.com");
  return [r.error?.http_code === 403 && /invite-only/.test(r.error.message), JSON.stringify(r)];
});
await check("the hook refuses a sign-up with no email", async () => [(await one(null, "select public.before_user_created('{\"user\": {}}') as r", [], "supabase_auth_admin")).r.error?.http_code === 403]);
await check("the hook lets an invited email in and marks the invite used", async () => {
  const r = await hook("Friend@example.com");
  const used = (await db.query("select used_at from public.invites where email = 'friend@example.com'")).rows[0].used_at;
  return [JSON.stringify(r) === "{}" && used, JSON.stringify(r)];
});
await check("a used invite's code can't be moved", async () => {
  const code = (await db.query("select code from public.invites where email = 'friend@example.com'")).rows[0].code;
  return [(await checkInvite("thief@example.com", code)) === "not_invited"];
});
await check("only Auth can call the hook", async () => [
  (await fails(null, "select public.before_user_created('{}')")) === "42501" && (await fails(A, "select public.before_user_created('{}')")) === "42501"]);
await check("a removed invite no longer lets anyone in", async () => {
  const id = (await invite(OWNER, "gone@example.com")).row.id;
  const r = (await one(OWNER, "select public.remove_invite($1) as r", [id])).r;
  return [r.status === "saved" && (await checkInvite("gone@example.com")) === "not_invited" && (await hook("gone@example.com")).error];
});
await check("anyone else can't remove an invite", async () => {
  const id = (await db.query("select id from public.invites where email = 'new-address@example.com'")).rows[0].id;
  const r = (await one(A, "select public.remove_invite($1) as r", [id])).r;
  return [r.status === "not_found" && (await checkInvite("new-address@example.com")) === "invited"];
});
await check("a removed email can be invited again", async () => [(await invite(OWNER, "gone@example.com")).status === "saved"]);

// ---- The nudge's push kind ------------------------------------------------------------------
await check("push_log takes the nudge kind", async () =>
  [(await fails(A, "insert into public.push_log (user_id, kind, item_key) values ($1, 'nudge', '2026-12-11')", [A], "service_role")) === null]);

// ---- Report -------------------------------------------------------------------------------
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
