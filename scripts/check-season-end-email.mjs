// The end-of-season email's eligibility (season_end_email_due and its tick), on a local PGlite
// copy: who is due and when, the timezone and logical-day edges, once per season and end date,
// a moved end date, the one nudge, the setting off, a disabled account, and what a user may
// write to season_endings.
//
//   PGLITE_DIR=<dir with @electric-sql/pglite> node scripts/check-season-end-email.mjs
import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; // New York (not the owner: the owner can't be disabled)
const B = "99999999-9999-4999-8999-999999999999"; // Kathmandu (+5:45)

const db = await localDb();
let checks = 0;
try {
  await db.exec(`
    insert into vault.decrypted_secrets values ('watch_refresh_url','https://example.org/api/watch/refresh'), ('watch_cron_secret','test');
  `);
  await db.query("insert into auth.users (id, email) values ($1, 'a@example.org')", [A]);
  await db.query("select public.provision_user($1)", [A]);
  await db.query("update public.settings set timezone = 'America/New_York' where user_id = $1", [A]);
  await db.query("insert into auth.users (id, email) values ($1, 'b@example.org')", [B]);
  await db.query("select public.provision_user($1)", [B]);
  await db.query("update public.settings set timezone = 'Asia/Kathmandu' where user_id = $1", [B]);

  const season = async (user, position, name, starts, ends) =>
    (await db.query(
      "insert into public.seasons (user_id, position, name, plan, starts_on, ends_on) values ($1, $2, $3, 'my secret plan', $4, $5) returning id",
      [user, position, name, starts, ends],
    )).rows[0].id;
  // A's older season ended inside the window too, but only the current season counts.
  await season(A, 1, "Summer 2026", "2026-06-01", "2026-12-19");
  const fall = await season(A, 2, "Fall 2026", "2026-09-01", "2026-12-20");
  const bSeason = await season(B, 1, "Winter", "2026-12-01", "2026-12-20");

  const due = async (at) =>
    (await db.query("select user_id, season_id, season_name, ends_on::text, kind from public.season_end_email_due($1::timestamptz) order by user_id", [`${at}+00`])).rows;
  const dueFor = async (at, user) => (await due(at)).filter((r) => r.user_id === user).map((r) => `${r.season_name}:${r.ends_on}:${r.kind}`);
  const expect = async (at, user, want, what) => {
    assert.deepEqual(await dueFor(at, user), want, `${what} (${at}Z)`);
    checks++;
  };
  const as = (sub, sql, params = []) =>
    db.transaction(async (tx) => {
      await tx.query("set local role authenticated");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
      return (await tx.query(sql, params)).rows;
    });

  // ---- New York: 9 AM the day after Dec 20, for 7 days --------------------------------------
  await expect("2026-12-21 03:59", A, [], "end day's evening (Dec 20 22:59 local)");
  await expect("2026-12-21 08:30", A, [], "3:30 AM Dec 21 is still logical Dec 20, and before 9");
  await expect("2026-12-21 13:59", A, [], "8:59 AM the day after");
  await expect("2026-12-21 14:00", A, ["Fall 2026:2026-12-20:first"], "9:00 AM the day after");
  await expect("2026-12-28 04:59", A, ["Fall 2026:2026-12-20:first"], "11:59 PM on day 7");
  await expect("2026-12-28 07:30", A, [], "2:30 AM on day 8 (logical day 7, before 9)");
  await expect("2026-12-28 14:00", A, [], "day 8: the window is over");

  // ---- Kathmandu, +5:45 --------------------------------------------------------------------
  await expect("2026-12-21 03:14", B, [], "8:59 AM Kathmandu");
  await expect("2026-12-21 03:15", B, ["Winter:2026-12-20:first"], "9:00 AM Kathmandu");

  // ---- The tick calls Vercel only when someone is due --------------------------------------
  const def = (await db.query("select pg_get_functiondef('public.season_end_email_tick()'::regprocedure) as sql")).rows[0].sql;
  const tick = async (at, want) => {
    await db.exec(def.replaceAll("public.season_end_email_due()", `public.season_end_email_due(timestamptz '${at}+00')`));
    assert.equal((await db.query("select public.season_end_email_tick() as id")).rows[0].id, want, `tick at ${at}`);
    checks++;
  };
  await tick("2026-12-21 03:00", null);
  await tick("2026-12-21 14:00", 0);
  assert.equal((await db.query("select count(*)::int as n from cron.job where jobname = 'season-end-email'")).rows[0].n, 1);

  // ---- Once per season and end date, then one nudge a week later ---------------------------
  await db.query("insert into public.season_endings (user_id, season_id, ends_on, emailed_at) values ($1, $2, '2026-12-20', '2026-12-21 14:00+00')", [A, fall]);
  await expect("2026-12-21 14:15", A, [], "emailed: not again");
  await expect("2026-12-28 13:59", A, [], "6 days 23:59 after the email");
  await expect("2026-12-28 14:00", A, ["Fall 2026:2026-12-20:nudge"], "a week after the email, recap unseen");
  await db.query("update public.season_endings set nudged_at = '2026-12-28 14:00+00' where season_id = $1", [fall]);
  await expect("2027-01-10 14:00", A, [], "nudged: never more");

  // Seeing the recap stops the nudge, and stops a first email that hasn't gone out yet.
  await db.query("update public.season_endings set nudged_at = null where season_id = $1", [fall]);
  assert.deepEqual(await as(A, "select public.mark_season_recap_seen($1, '2026-12-20') as r", [fall]), [{ r: { status: "saved" } }]);
  await expect("2026-12-28 14:00", A, [], "recap seen: no nudge");
  assert.deepEqual(await as(B, "select public.mark_season_recap_seen($1, '2026-12-20') as r", [bSeason]), [{ r: { status: "saved" } }]);
  await expect("2026-12-21 03:15", B, [], "recap seen before 9 AM: no first email");
  // Marking again keeps the first time.
  const firstSeen = (await db.query("select recap_seen_at from public.season_endings where season_id = $1", [bSeason])).rows[0].recap_seen_at;
  await as(B, "select public.mark_season_recap_seen($1, '2026-12-20')", [bSeason]);
  assert.deepEqual((await db.query("select recap_seen_at from public.season_endings where season_id = $1", [bSeason])).rows[0].recap_seen_at, firstSeen);

  // ---- A moved end date starts over --------------------------------------------------------
  await db.query("update public.seasons set ends_on = '2027-01-05' where id = $1", [fall]);
  await expect("2026-12-28 14:00", A, [], "end date pushed into the future: not ended");
  await expect("2027-01-06 14:00", A, ["Fall 2026:2027-01-05:first"], "the new end date passes: emails again");
  // Moved into the past, within a week: ends now and emails.
  await db.query("update public.seasons set ends_on = '2027-01-03' where id = $1", [fall]);
  await expect("2027-01-05 14:00", A, ["Fall 2026:2027-01-03:first"], "end date moved into the recent past");
  // Moved far into the past: no email about it.
  await db.query("update public.seasons set ends_on = '2026-10-01' where id = $1", [fall]);
  await expect("2027-01-05 14:00", A, [], "end date moved months back");
  await db.query("update public.seasons set ends_on = '2027-01-03' where id = $1", [fall]);

  // ---- Who never gets one ------------------------------------------------------------------
  await db.query("update public.weekly_email set season_end_email = false where user_id = $1", [A]);
  await expect("2027-01-05 14:00", A, [], "the setting off");
  await db.query("update public.weekly_email set season_end_email = true where user_id = $1", [A]);
  await db.query("insert into public.account_access (user_id, disabled_at) values ($1, now()) on conflict (user_id) do update set disabled_at = now()", [A]);
  await expect("2027-01-05 14:00", A, [], "a disabled account");
  await db.query("update public.account_access set disabled_at = null where user_id = $1", [A]);
  await expect("2027-01-05 14:00", A, ["Fall 2026:2027-01-03:first"], "re-enabled");
  await db.query("update public.seasons set ends_on = null where id = $1", [fall]);
  await expect("2027-01-05 14:00", A, [], "no end date: never ends");
  await db.query("update public.seasons set ends_on = '2027-01-03' where id = $1", [fall]);
  const spring = await season(A, 3, "Spring 2027", "2027-01-04", null);
  await expect("2027-01-05 14:00", A, [], "a newer season with no end is current");
  await db.query("update public.seasons set deleted_at = now() where id = $1", [spring]);
  await expect("2027-01-05 14:00", A, ["Fall 2026:2027-01-03:first"], "the newer season deleted: Fall is current again");
  // A broken timezone skips that user, not everyone.
  await db.query("update public.settings set timezone = 'invalid/zone' where user_id = $1", [B]);
  await db.query("update public.seasons set ends_on = '2027-01-03' where id = $1", [bSeason]);
  await expect("2027-01-05 14:00", B, [], "an unknown timezone");
  await expect("2027-01-05 14:00", A, ["Fall 2026:2027-01-03:first"], "others unaffected by B's timezone");

  // ---- What a user may do ------------------------------------------------------------------
  await assert.rejects(as(A, "select * from public.season_end_email_due()"), /permission denied/);
  await assert.rejects(as(A, "select public.season_end_email_tick()"), /permission denied/);
  await assert.rejects(as(A, "update public.season_endings set emailed_at = null"), /permission denied/);
  assert.deepEqual(await as(B, "select count(*)::int as n from public.season_endings where user_id = $1", [A]), [{ n: 0 }], "B can't read A's rows");
  assert.deepEqual(await as(B, "select public.mark_season_recap_seen($1, '2027-01-03') as r", [fall]), [{ r: { status: "not_found" } }], "B can't mark A's season");
  checks += 5;

  console.log(`Season end email eligibility passed (${checks} checks)`);
} finally {
  await db.close();
}
