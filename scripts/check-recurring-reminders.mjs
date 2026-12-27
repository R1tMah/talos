// Checks 20261227160000_recurring_reminders and 20261227160100_friday_reminder_recurring on a
// local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-recurring-reminders.mjs
//
// Each schedule's next and latest day (month-end, Feb 29); the job makes exactly one copy, none
// while the last one is open, and a fresh one on the next day after Done; a save makes today's
// copy at once but never one for a past day; another user can't read or write rules; Undo of add,
// edit and delete; the Friday job moved onto a rule, its open copy still blocking, safe to re-run.
// Exits 1 if any check fails. tests/db/recurring_reminders.sql checks the same once applied.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MAIN = "20261227160000_recurring_reminders.sql";
const FRIDAY = "20261227160100_friday_reminder_recurring.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
await applyMigrations(db, { to: MAIN });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await db.query("select public.provision_user($1)", [FRIEND]);
// What the old Friday job left: one open copy, and the job itself.
const oldCopy = (await db.query(
  "insert into public.reminders (user_id, noted_date, body, due_date) values ($1, '2026-12-25', 'Update your work journal', '2026-12-25') returning id",
  [OWNER],
)).rows[0].id;
await db.query("select cron.schedule('friday-work-journal', '0 12 * * 5', $$select public.add_scheduled_reminder('Update your work journal', '440421a2-aa8b-4990-875e-f1433dd8be01')$$)");
await applyMigrations(db, { from: MAIN, to: FRIDAY });

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const val = async (sql, params) => (await db.query(`select ${sql} as v`, params)).rows[0].v;
const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);
let checks = 0;
const eq = (got, want, what) => {
  assert.deepEqual(got, want, what);
  checks++;
};

// ---- Schedule arithmetic ----------------------------------------------------------------------
const after = async (rep, wd, m, md, from) =>
  day(await val("public.recurring_on_or_after($1, $2::smallint[], $3::smallint, $4::smallint, $5::date)", [rep, wd, m, md, from]));
const before = async (rep, wd, m, md, to) =>
  day(await val("public.recurring_on_or_before($1, $2::smallint[], $3::smallint, $4::smallint, $5::date)", [rep, wd, m, md, to]));

eq(await after("daily", null, null, null, "2026-12-27"), "2026-12-27", "daily: the same day");
eq(await after("weekly", "{2}", null, null, "2026-12-27"), "2026-12-29", "weekly Tue from Sun Dec 27");
eq(await after("weekly", "{0}", null, null, "2026-12-27"), "2026-12-27", "weekly Sun on a Sunday");
eq(await after("weekly", "{1,3,5}", null, null, "2026-12-29"), "2026-12-30", "Mon/Wed/Fri from Tue");
eq(await before("weekly", "{1,3,5}", null, null, "2026-12-29"), "2026-12-28", "Mon/Wed/Fri on or before Tue");
eq(await after("monthly", null, null, 1, "2026-12-27"), "2027-01-01", "monthly 1st rolls into next month");
eq(await after("monthly", null, null, 31, "2027-02-01"), "2027-02-28", "the 31st falls on Feb 28");
eq(await after("monthly", null, null, 31, "2028-02-01"), "2028-02-29", "the 31st falls on Feb 29 in a leap year");
eq(await after("monthly", null, null, 31, "2027-03-01"), "2027-03-31", "the 31st in a 31-day month");
eq(await after("monthly", null, null, 30, "2027-03-31"), "2027-04-30", "the 30th, past this month's, goes to next");
eq(await before("monthly", null, null, 31, "2027-03-15"), "2027-02-28", "monthly 31st on or before mid-March");
eq(await before("monthly", null, null, 15, "2027-01-10"), "2026-12-15", "monthly back across a year");
eq(await after("yearly", null, 3, 3, "2026-12-27"), "2027-03-03", "yearly Mar 3");
eq(await after("yearly", null, 3, 3, "2027-03-03"), "2027-03-03", "yearly Mar 3 on the day");
eq(await after("yearly", null, 2, 29, "2026-12-27"), "2027-02-28", "Feb 29 falls on Feb 28 in other years");
eq(await after("yearly", null, 2, 29, "2027-03-01"), "2028-02-29", "Feb 29 in a leap year");
eq(await before("yearly", null, 2, 29, "2029-01-01"), "2028-02-29", "Feb 29 on or before, back a year");
eq(await before("yearly", null, 3, 3, "2027-03-02"), "2026-03-03", "yearly on or before, the day before");

// ---- The shape check --------------------------------------------------------------------------
const rejects = (sql, params) => db.query(sql, params).then(() => null, (e) => e.code);
const ins = "insert into public.recurring_reminders (user_id, body, repeats, weekdays, month, month_day, start_date, saved_on) values ($1, 'x', $2, $3::smallint[], $4, $5, '2026-01-01', '2026-01-01')";
eq(await rejects(ins, [OWNER, "weekly", "{}", null, null]), "23514", "weekly needs a day");
eq(await rejects(ins, [OWNER, "weekly", "{7}", null, null]), "23514", "weekday 7 is refused");
eq(await rejects(ins, [OWNER, "monthly", null, null, null]), "23514", "monthly needs a day");
eq(await rejects(ins, [OWNER, "yearly", null, 2, 30]), "23514", "Feb 30 is refused");
eq(await rejects(ins, [OWNER, "daily", "{1}", null, null]), "23514", "daily takes no weekdays");

// ---- The job: one copy, no pile-up, the next one after Done ------------------------------------
const rule = async (repeats, weekdays, month, monthDay, start, savedOn, body) =>
  (await db.query(
    "insert into public.recurring_reminders (user_id, body, repeats, weekdays, month, month_day, start_date, saved_on) values ($1, $2, $3, $4::smallint[], $5, $6, $7, $8) returning id",
    [OWNER, body, repeats, weekdays, month, monthDay, start, savedOn],
  )).rows[0].id;
const catchUp = (id, today) => val("public.recurring_reminder_catch_up($1, $2::date)", [id, today]);
const copies = async (id) =>
  (await db.query(
    "select r.id, r.due_date::text as due, r.done_at, r.deleted_at from public.recurring_reminder_occurrences o join public.reminders r on r.id = o.reminder_id where o.recurring_id = $1 order by r.created_at",
    [id],
  )).rows;

const trash = await rule("weekly", "{2}", null, null, "2026-12-01", "2026-12-01", "Take out the trash");
// Dec 22 was a Tuesday on or after start and saved_on, so a tick on Monday Dec 28 makes Dec 22's copy.
assert.notEqual(await catchUp(trash, "2026-12-28"), null);
let cs = await copies(trash);
eq(cs.length, 1, "a missed Tuesday makes one copy");
eq(cs[0].due, "2026-12-22", "due on the day it fell on");
assert.notEqual(await val("(select count(*)::int from public.actions where row_id = $1 and tool = 'schedule')", [cs[0].id]), 0);
eq(await catchUp(trash, "2026-12-28"), null, "the same day again makes nothing");
eq(await catchUp(trash, "2026-12-29"), null, "next Tuesday, the last copy still open: skipped");
eq((await copies(trash)).length, 1, "no pile-up");
eq(await catchUp(trash, "2027-01-05"), null, "another Tuesday, still open: skipped");
eq((await copies(trash)).length, 1, "several missed weeks, still one copy");
await db.query("update public.reminders set done_at = now() where id = $1", [cs[0].id]);
eq(await catchUp(trash, "2027-01-07"), null, "after Done, not until the next Tuesday");
eq((await copies(trash)).length, 1, "nothing on Thursday");
assert.notEqual(await catchUp(trash, "2027-01-12"), null);
cs = await copies(trash);
eq(cs.map((c) => c.due), ["2026-12-22", "2027-01-12"], "the next Tuesday makes a fresh copy");

const fresh = await rule("monthly", null, null, 1, "2026-12-27", "2026-12-27", "Pay rent");
eq(await catchUp(fresh, "2026-12-27"), null, "a rule saved today never makes a copy for an earlier day");
eq((await copies(fresh)).length, 0, "no copy for Dec 1");
assert.notEqual(await catchUp(fresh, "2027-01-01"), null);
eq((await copies(fresh)).map((c) => c.due), ["2027-01-01"], "Jan 1 makes January's copy");

// Dismissing (or undoing) a copy doesn't bring it back the same day.
const daily = await rule("daily", null, null, null, "2027-01-01", "2027-01-01", "Stretch");
await catchUp(daily, "2027-01-02");
await db.query("update public.reminders set deleted_at = now() where id = $1", [(await copies(daily))[0].id]);
eq(await catchUp(daily, "2027-01-02"), null, "a dismissed copy isn't made again that day");
assert.notEqual(await catchUp(daily, "2027-01-03"), null);
eq((await copies(daily)).length, 2, "the next day makes a new one");

// The tick runs every live rule, with each user's own today, and skips deleted ones.
await db.query("update public.recurring_reminders set deleted_at = now() where id = $1", [daily]);
eq(typeof (await val("public.recurring_reminders_tick()")), "number", "the tick runs");
eq((await copies(daily)).length, 2, "a deleted rule makes nothing");
eq(await val("(select count(*)::int from cron.job where jobname = 'recurring-reminders')"), 1, "the hourly job is scheduled");

// ---- Copies on the banner ---------------------------------------------------------------------
const lastTrash = (await copies(trash))[1].id;
eq((await as(OWNER, "select repeats from public.open_reminders where id = $1", [lastTrash]))[0]?.repeats, true, "a copy is tagged on the banner");
const plain = (await as(OWNER, "select public.add_reminder('plain', null, '2027-01-01') as r"))[0].r.row.id;
eq((await as(OWNER, "select repeats from public.open_reminders where id = $1", [plain]))[0]?.repeats, false, "an ordinary reminder isn't");

// ---- The app's writes and Undo ------------------------------------------------------------------
const today = day(await val("public.user_today($1)", [OWNER]));
const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
const add = (await as(OWNER, "select public.add_recurring_reminder('Water plants', 'weekly', $1::smallint[], null, null, $2::date) as r", [`{${dow},${dow}}`, today]))[0].r;
eq(add.status, "saved", "the owner adds a rule");
eq(add.row.weekdays, [dow], "weekdays are kept sorted and distinct");
eq(add.action_ids.length, 2, "a rule whose day is today makes today's copy at once, in the same Undo");
const added = add.row.id;
eq((await copies(added)).map((c) => c.due), [today], "today's copy");
const listed = (await as(OWNER, "select next_date::text as next from public.open_recurring_reminders where id = $1", [added]))[0];
eq(listed.next, day(new Date(new Date(`${today}T12:00:00Z`).getTime() + 7 * 864e5)), "the screen shows next week as the next one");

const edit = (await as(OWNER, "select public.update_recurring_reminder($1, 'Water the plants', 'monthly', null, null, 31::smallint, $2::date) as r", [added, today]))[0].r;
eq(edit.status, "saved", "the owner edits it");
eq(edit.action_ids.length, 1, "an edit doesn't make a second copy for today");
const undo = async (id) => (await as(OWNER, "select public.undo_action($1) as r", [id]))[0].r.status;
eq(await undo(edit.action_id), "done", "Undo of the edit");
eq((await as(OWNER, "select body, repeats from public.recurring_reminders where id = $1", [added]))[0], { body: "Water plants", repeats: "weekly" }, "the edit is undone");

const del = (await as(OWNER, "select public.delete_recurring_reminder($1) as r", [added]))[0].r;
eq(del.status, "saved", "the owner deletes it");
eq((await as(OWNER, "select count(*)::int as n from public.open_recurring_reminders where id = $1", [added]))[0].n, 0, "off the screen");
eq((await copies(added))[0].deleted_at, null, "its open copy stays on the banner");
eq(await undo(del.action_id), "done", "Undo of the delete");
eq((await as(OWNER, "select count(*)::int as n from public.open_recurring_reminders where id = $1", [added]))[0].n, 1, "back on the screen");

const add2 = (await as(OWNER, "select public.add_recurring_reminder('Call mom', 'yearly', null, 3::smallint, 3::smallint, $1::date) as r", [today]))[0].r;
eq(await undo(add2.action_id), "done", "Undo of the add");
eq((await as(OWNER, "select count(*)::int as n from public.open_recurring_reminders where id = $1", [add2.row.id]))[0].n, 0, "the added rule is gone");

// ---- Another user ---------------------------------------------------------------------------------
eq((await as(FRIEND, "select count(*)::int as n from public.recurring_reminders"))[0].n, 0, "another user sees no rules");
eq((await as(FRIEND, "select count(*)::int as n from public.recurring_reminder_occurrences"))[0].n, 0, "nor any links");
eq((await as(FRIEND, "select count(*)::int as n from public.open_recurring_reminders"))[0].n, 0, "nor the screen's list");
eq(await as(FRIEND, "select public.add_recurring_reminder('x', 'daily', null, null, null, current_date)").then(() => null, (e) => e.code), "42501", "another user can't add a rule");
eq((await as(FRIEND, "select public.update_recurring_reminder($1, 'x', 'daily', null, null, null, current_date) as r", [trash]))[0].r.status, "not_found", "nor edit the owner's");
eq((await as(FRIEND, "select public.delete_recurring_reminder($1) as r", [trash]))[0].r.status, "not_found", "nor delete it");
eq(await as(FRIEND, "insert into public.recurring_reminders (user_id, body, repeats, start_date, saved_on) values ($1, 'x', 'daily', current_date, current_date)", [FRIEND]).then(() => null, (e) => e.code), "42501", "nor insert one directly");
eq(await as(OWNER, "select public.recurring_reminders_tick()").then(() => null, (e) => e.code), "42501", "the app can't run the tick");

// ---- The Friday job moves onto a rule -------------------------------------------------------------
await applyMigrations(db, { from: FRIDAY });
const friday = async () =>
  (await db.query("select id, repeats, weekdays from public.recurring_reminders where user_id = $1 and body = 'Update your work journal' and deleted_at is null", [OWNER])).rows;
let fr = await friday();
eq(fr.length, 1, "one Friday rule");
eq([fr[0].repeats, fr[0].weekdays], ["weekly", [5]], "weekly on Friday");
eq(await val("(select recurring_id from public.recurring_reminder_occurrences where reminder_id = $1)", [oldCopy]), fr[0].id, "the open copy is linked to it");
eq(await catchUp(fr[0].id, "2027-01-01"), null, "the open copy still blocks next Friday's");
eq(await val("(select count(*)::int from cron.job where jobname = 'friday-work-journal')"), 0, "the old job is gone");
eq(await val("to_regprocedure('public.add_scheduled_reminder(text, uuid)') is null"), true, "and its function");
await db.exec(readFileSync(new URL(`../supabase/migrations/${FRIDAY}`, import.meta.url), "utf8"));
eq((await friday()).length, 1, "re-running makes no second rule");

await db.close();
console.log(`recurring reminders: ${checks} checks passed.`);
