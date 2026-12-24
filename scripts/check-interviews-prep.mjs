// Checks 20261224210000_interview_events_prep_log on a local copy of the schema: no production
// access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-interviews-prep.mjs
//
// An account made before the migration keeps every callback, and Undo of a callback action
// logged before it still works. Schedule → reschedule → cancel, each undone, with the history
// and the linked reminder following; daylight-saving starts; an event on a saved opportunity
// keeps its opportunity through applying; link and unlink; the preparation log with a renamed
// and an archived activity type; another user can't read or write any of it; account deletion
// and the demo reset get through the new tables. Exits 1 if any check fails.
// tests/db/interviews_prep.sql checks the same once applied.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";

const MIGRATION = "20261224210000_interview_events_prep_log.sql";
const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OTHER = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";
const FUTURE = "2027-03-09";

const db = await openLocalDb();
async function as(sub, sql, params = [], role = "authenticated") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, `select ${sql} as r`, params)).r;
const fails = (sub, sql, params = [], role) => as(sub, sql, params, role).then(() => null, (e) => e.code ?? e.message);
const iso = (t) => (t == null ? null : new Date(t).toISOString());
// node-postgres reads a date column as a Date at UTC midnight; jsonb results carry the string.
const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);

// ==== Before: an account with the callbacks real accounts have ==============================
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);

const applied = (await r(ME, "public.save_application('Acme', 'Analyst', '2026-11-01', 'Applied', null)")).row;
const saved = (await r(ME, "public.add_application_reminder('Globex', 'Teacher', '2026-11-02')")).row;
const linkedCb = (await r(ME, "public.log_callback('2026-11-06', 'Acme', 'Interview', null, 'Advanced', 'Went well.\n  Verbatim.')")).row;
const oaCb = (await r(ME, "public.log_callback('2026-11-07', 'Initech', 'OA', '508/600', null, null)")).row;
const undatedCb = (await r(ME, "public.log_callback(null, 'Hooli', 'Recruiter')")).row;
await r(ME, "public.add_callback_update($1, 'thread note')", [linkedCb.id]);
const preEdit = await r(ME, "public.update_callback($1, '2026-11-08', 'Initech', 'OA', '510/600', null)", [oaCb.id]);
const otherApp = (await r(OTHER, "public.save_application('Umbrella', 'Chef', '2026-11-03', 'Applied', null)")).row;
const otherCb = (await r(OTHER, "public.log_callback('2026-11-09', 'Umbrella', 'Interview')")).row;

const callbacksBefore = JSON.stringify(await as(ME, "select * from public.callbacks order by id"));
const threadsBefore = JSON.stringify(await as(ME, "select * from public.callback_updates order by id"));
const countsBefore = JSON.stringify(await as(ME, "select * from public.callback_counts order by kind"));

await applyMigrations(db, { from: MIGRATION });

// ==== Checks =================================================================================
const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const event = (sub, callbackId) => one(sub, "select * from public.interview_events where callback_id = $1", [callbackId]);
const callback = (sub, id) => one(sub, "select * from public.callbacks where id = $1", [id]);
const changes = (sub, callbackId) => as(sub, "select * from public.interview_event_changes where callback_id = $1 and deleted_at is null order by created_at, id", [callbackId]);
const reminder = (sub, id) => one(sub, "select * from public.reminders where id = $1", [id]);
const undoAll = (sub, out) => r(sub, "public.undo_actions($1::uuid[], $2::uuid)", [[...out.action_ids].reverse(), out.action_id]);
const oppOf = async (sub, callbackId) => (await one(sub, "select opportunity_id from public.interview_event_opportunities() where callback_id = $1", [callbackId]))?.opportunity_id ?? null;

await check("an account made before the migration keeps every callback, thread and count as it was", async () => {
  const cbs = JSON.stringify(await as(ME, "select * from public.callbacks order by id"));
  const threads = JSON.stringify(await as(ME, "select * from public.callback_updates order by id"));
  const counts = JSON.stringify(await as(ME, "select * from public.callback_counts order by kind"));
  const events = (await one(ME, "select count(*)::int as n from public.interview_events")).n;
  return [cbs === callbacksBefore && threads === threadsBefore && counts === countsBefore && events === 0, JSON.stringify({ events })];
});

await check("Undo of a callback edit logged before the migration still works", async () => {
  const u = await r(ME, "public.undo_action($1)", [preEdit.action_id]);
  const cb = await callback(ME, oaCb.id);
  return [u.status === "done" && cb.score === "508/600" && day(cb.logical_date) === "2026-11-07", JSON.stringify({ u, cb })];
});

await check("old callbacks read through the link rule: application_id → its opportunity, else none", async () => {
  const a = await oppOf(ME, linkedCb.id);
  const b = await oppOf(ME, undatedCb.id);
  return [a === applied.id && b === null, JSON.stringify({ a, b })];
});

// ---- Schedule ----
let sched;
await check("schedule: callback + event + 'scheduled' history in one call, 10:00 New York stored as its instant", async () => {
  sched = await r(ME, "public.schedule_interview_event(' Acme ', 'Interview', $1, '10:00', 'America/New_York', 45, ' Round 2 ', 'Zoom: https://x.test/1', 'Sam (recruiter)', ' Read the posting.\n', $2)", [FUTURE, applied.id]);
  const cb = await callback(ME, sched.callback.id);
  const e = await event(ME, cb.id);
  const h = await changes(ME, cb.id);
  return [sched.status === "saved" && sched.action_ids.length === 3 && sched.action_id === sched.action_ids[2]
    && day(cb.logical_date) === FUTURE && cb.company === "Acme" && cb.kind === "Interview" && cb.application_id === applied.id
    && iso(e.starts_at) === "2027-03-09T15:00:00.000Z" && e.time_zone === "America/New_York" && e.status === "scheduled"
    && e.duration_minutes === 45 && e.round_label === "Round 2" && e.prep_notes === " Read the posting.\n" && e.opportunity_id === applied.id
    && h.length === 1 && h[0].change === "scheduled" && day(h[0].to_date) === FUTURE && iso(h[0].to_starts_at) === iso(e.starts_at),
  JSON.stringify({ sched, e, h })];
});

await check("daylight saving: 10:00 New York is 15:00 UTC before the change and 14:00 after; a gap time moves forward", async () => {
  const before = await r(ME, "public.schedule_interview_event('DST Co', 'Interview', '2027-03-13', '10:00', 'America/New_York')");
  const after = await r(ME, "public.schedule_interview_event('DST Co', 'Interview', '2027-03-15', '10:00', 'America/New_York')");
  const gap = await r(ME, "public.schedule_interview_event('DST Co', 'Interview', '2027-03-14', '02:30', 'America/New_York')");
  return [iso(before.row.starts_at) === "2027-03-13T15:00:00.000Z" && iso(after.row.starts_at) === "2027-03-15T14:00:00.000Z"
    && iso(gap.row.starts_at) === "2027-03-14T07:30:00.000Z", JSON.stringify([before.row.starts_at, after.row.starts_at, gap.row.starts_at])];
});

await check("schedule refuses a time without a zone, an unknown zone, no date, no type, a bad length", async () => {
  const outs = [
    await r(ME, "public.schedule_interview_event('X', 'Interview', $1, '10:00')", [FUTURE]),
    await r(ME, "public.schedule_interview_event('X', 'Interview', $1, '10:00', 'Mars/Olympus')", [FUTURE]),
    await r(ME, "public.schedule_interview_event('X', 'Interview', $1, '10:00', 'EST5EDT+3')", [FUTURE]),
    await r(ME, "public.schedule_interview_event('X', 'Interview', null)"),
    await r(ME, "public.schedule_interview_event('X', '  ', $1)", [FUTURE]),
    await r(ME, "public.schedule_interview_event('', 'Interview', $1)", [FUTURE]),
    await r(ME, "public.schedule_interview_event('X', 'Interview', $1, p_duration_minutes => 0)", [FUTURE]),
  ];
  return [outs.every((o) => o.status === "invalid"), JSON.stringify(outs)];
});

await check("a date-only event stores no instant and no zone", async () => {
  const out = await r(ME, "public.schedule_interview_event('Hooli', 'Assessment', $1, null, 'America/New_York')", [FUTURE]);
  return [out.status === "saved" && out.row.starts_at === null && out.row.time_zone === null, JSON.stringify(out.row)];
});

// ---- Reminder, reschedule, cancel ----
let rem;
await check("a reminder on the event's day: due on the event's local date (date-only, not long-term)", async () => {
  rem = await r(ME, "public.set_interview_event_reminder($1, 'Interview: Acme')", [sched.callback.id]);
  const rr = await reminder(ME, rem.reminder.id);
  const e = await event(ME, sched.callback.id);
  return [rem.status === "saved" && day(rr.due_date) === FUTURE && rr.surface_date === null && rr.body === "Interview: Acme"
    && e.reminder_id === rr.id && rem.action_ids.length === 2, JSON.stringify(rem)];
});

let resched;
await check("reschedule moves the callback's day, the event, the open reminder, and writes from → to history", async () => {
  resched = await r(ME, "public.reschedule_interview_event($1, '2027-03-11', '15:30', 'Europe/London', 'They asked to move it.')", [sched.callback.id]);
  const cb = await callback(ME, sched.callback.id);
  const e = await event(ME, cb.id);
  const h = await changes(ME, cb.id);
  const rr = await reminder(ME, rem.reminder.id);
  const last = h[h.length - 1];
  return [resched.status === "saved" && resched.action_ids.length === 4 && day(cb.logical_date) === "2027-03-11"
    && iso(e.starts_at) === "2027-03-11T15:30:00.000Z" && e.time_zone === "Europe/London" && day(rr.due_date) === "2027-03-11"
    && last.change === "rescheduled" && day(last.from_date) === FUTURE && iso(last.from_starts_at) === "2027-03-09T15:00:00.000Z"
    && last.from_time_zone === "America/New_York" && day(last.to_date) === "2027-03-11" && last.note === "They asked to move it.",
  JSON.stringify({ resched, h })];
});

await check("the same time again: saved, nothing written", async () => {
  const again = await r(ME, "public.reschedule_interview_event($1, '2027-03-11', '15:30', 'Europe/London')", [sched.callback.id]);
  return [again.status === "saved" && again.action_id === null && again.action_ids.length === 0, JSON.stringify(again)];
});

await check("Undo of the reschedule puts the time, day and reminder back and leaves no reschedule in history", async () => {
  const u = await undoAll(ME, resched);
  const cb = await callback(ME, sched.callback.id);
  const e = await event(ME, cb.id);
  const h = await changes(ME, cb.id);
  const rr = await reminder(ME, rem.reminder.id);
  return [u.status === "done" && day(cb.logical_date) === FUTURE && iso(e.starts_at) === "2027-03-09T15:00:00.000Z" && e.time_zone === "America/New_York"
    && day(rr.due_date) === FUTURE && h.length === 1 && h[0].change === "scheduled", JSON.stringify({ u, h })];
});

let canceled;
await check("cancel: status canceled, history kept, the open reminder removed; the callback stays", async () => {
  await r(ME, "public.reschedule_interview_event($1, '2027-03-12', '09:00', 'America/Chicago')", [sched.callback.id]);
  canceled = await r(ME, "public.set_interview_event_status($1, 'canceled', 'Position filled.')", [sched.callback.id]);
  const cb = await callback(ME, sched.callback.id);
  const e = await event(ME, cb.id);
  const h = await changes(ME, cb.id);
  const rr = await reminder(ME, rem.reminder.id);
  return [canceled.status === "saved" && e.status === "canceled" && cb.deleted_at === null && rr.deleted_at !== null
    && h.map((x) => x.change).join() === "scheduled,rescheduled,canceled" && h[2].note === "Position filled."
    && day(h[2].from_date) === "2027-03-12", JSON.stringify({ canceled, h })];
});

await check("a canceled event can't be marked held; Undo of the cancel makes it scheduled with its reminder back", async () => {
  const refused = await r(ME, "public.set_interview_event_status($1, 'completed')", [sched.callback.id]);
  const u = await undoAll(ME, canceled);
  const e = await event(ME, sched.callback.id);
  const rr = await reminder(ME, rem.reminder.id);
  const h = await changes(ME, sched.callback.id);
  return [refused.status === "invalid" && u.status === "done" && e.status === "scheduled" && rr.deleted_at === null
    && h.map((x) => x.change).join() === "scheduled,rescheduled", JSON.stringify({ refused, u })];
});

await check("canceled then rebooked: reschedule makes it scheduled again, with both in history", async () => {
  await r(ME, "public.set_interview_event_status($1, 'canceled')", [sched.callback.id]);
  const out = await r(ME, "public.reschedule_interview_event($1, '2027-03-20', '11:00', 'America/New_York')", [sched.callback.id]);
  const e = await event(ME, sched.callback.id);
  const h = await changes(ME, sched.callback.id);
  return [out.status === "saved" && e.status === "scheduled" && h.map((x) => x.change).join() === "scheduled,rescheduled,canceled,rescheduled",
    JSON.stringify(h.map((x) => x.change))];
});

await check("held: marked completed, then it can't be canceled or moved", async () => {
  const done = await r(ME, "public.set_interview_event_status($1, 'completed', 'Panel of three.')", [sched.callback.id]);
  const cancel = await r(ME, "public.set_interview_event_status($1, 'canceled')", [sched.callback.id]);
  const move = await r(ME, "public.reschedule_interview_event($1, '2027-04-01')", [sched.callback.id]);
  const again = await r(ME, "public.set_interview_event_status($1, 'completed')", [sched.callback.id]);
  return [done.status === "saved" && cancel.status === "invalid" && move.status === "invalid" && again.action_id === null,
    JSON.stringify({ done, cancel, move, again })];
});

await check("an old callback gets its event row on the first write, with the status it read as", async () => {
  const det = await r(ME, "public.update_interview_event($1, 60, 'Final', null, null, 'notes')", [linkedCb.id]);
  const e = await event(ME, linkedCb.id);
  const cb = await callback(ME, linkedCb.id);
  return [det.status === "saved" && det.action_ids.length === 1 && e.status === "completed" && e.round_label === "Final"
    && cb.debrief === "Went well.\n  Verbatim." && cb.outcome === "Advanced", JSON.stringify({ det, e })];
});

await check("details unchanged: saved, no action; Undo of the first details write removes the row and history stays empty", async () => {
  const same = await r(ME, "public.update_interview_event($1, 60, 'Final', '', '  ', 'notes')", [linkedCb.id]);
  const first = (await as(ME, "select id from public.actions where table_name = 'interview_events' and row_id = (select id from public.interview_events where callback_id = $1) order by created_at limit 1", [linkedCb.id]))[0];
  const u = await r(ME, "public.undo_action($1)", [first.id]);
  const e = await event(ME, linkedCb.id);
  const back = await r(ME, "public.update_interview_event($1, null, 'Again', null, null, null)", [linkedCb.id]);
  const e2 = await event(ME, linkedCb.id);
  return [same.action_id === null && u.status === "done" && e.deleted_at !== null && back.status === "saved"
    && e2.id === e.id && e2.deleted_at === null && e2.round_label === "Again", JSON.stringify({ same, u, back })];
});

// ---- Opportunities ----
let onSaved;
await check("an event on a saved opportunity: stored under its id, callback not tied to an application", async () => {
  onSaved = await r(ME, "public.schedule_interview_event('', 'Recruiter screen', $1, '13:00', 'America/Los_Angeles', p_record_id => $2)", [FUTURE, saved.id]);
  const cb = await callback(ME, onSaved.callback.id);
  return [onSaved.status === "saved" && cb.company === "Globex" && cb.application_id === null && onSaved.row.opportunity_id === saved.id
    && (await oppOf(ME, cb.id)) === saved.id, JSON.stringify(onSaved)];
});

await check("applying keeps the event on the same opportunity id, and Undo of the apply too", async () => {
  const app = await r(ME, "public.apply_application_reminder($1, '2026-12-01')", [saved.id]);
  const afterApply = await oppOf(ME, onSaved.callback.id);
  const resolved = await r(ME, "public.opportunity_id($1)", [onSaved.row.opportunity_id]);
  const ids = (await as(ME, "select id from public.actions where created_at >= (select created_at from public.actions where id = $1) and undone_at is null and tool <> 'undo' order by created_at desc", [app.action_id])).map((x) => x.id);
  for (const id of ids) await r(ME, "public.undo_action($1)", [id]);
  const afterUndo = await oppOf(ME, onSaved.callback.id);
  return [app.status === "saved" && afterApply === saved.id && resolved === saved.id && afterUndo === saved.id, JSON.stringify({ afterApply, afterUndo })];
});

await check("link an old callback to a saved opportunity, then to an application, then unlink; Undo each", async () => {
  const toSaved = await r(ME, "public.link_interview_event($1, $2)", [undatedCb.id, saved.id]);
  const a = [await oppOf(ME, undatedCb.id), (await callback(ME, undatedCb.id)).application_id];
  const toApp = await r(ME, "public.link_interview_event($1, $2)", [undatedCb.id, applied.id]);
  const b = [await oppOf(ME, undatedCb.id), (await callback(ME, undatedCb.id)).application_id];
  const unlink = await r(ME, "public.link_interview_event($1, null)", [undatedCb.id]);
  const c = [await oppOf(ME, undatedCb.id), (await callback(ME, undatedCb.id)).application_id];
  const u = await undoAll(ME, unlink);
  const d = [await oppOf(ME, undatedCb.id), (await callback(ME, undatedCb.id)).application_id];
  return [toSaved.status === "saved" && a[0] === saved.id && a[1] === null && toApp.status === "saved" && b[0] === applied.id && b[1] === applied.id
    && unlink.status === "saved" && c[0] === null && c[1] === null && u.status === "done" && d[0] === applied.id && d[1] === applied.id,
  JSON.stringify({ a, b, c, d })];
});

await check("history can't be rewritten; only Undo's soft delete touches it", async () => {
  const h = (await changes(ME, sched.callback.id))[0];
  const a = await fails(ME, "update public.interview_event_changes set to_date = '2020-01-01' where id = $1", [h.id]);
  const b = await fails(ME, "update public.interview_events set callback_id = $2 where callback_id = $1", [sched.callback.id, oaCb.id]);
  return [a === "23514" && b === "23514", JSON.stringify({ a, b })];
});

// ---- Preparation ----
let first;
await check("log with a suggested name: the type is made in the same call; the same name in another case reuses it", async () => {
  first = await r(ME, "public.log_prep_entry('2026-12-20', p_activity_name => 'Interview practice', p_duration_minutes => 30, p_notes => '  Asked about\nteams. ')");
  const second = await r(ME, "public.log_prep_entry('2026-12-21', p_activity_name => 'interview PRACTICE', p_quantity => 3, p_unit => 'questions', p_record_id => $1)", [applied.id]);
  const types = await as(ME, "select * from public.prep_activity_types");
  return [first.status === "saved" && first.action_ids.length === 2 && second.action_ids.length === 1 && types.length === 1
    && first.row.notes === "  Asked about\nteams. " && second.row.opportunity_id === applied.id && second.row.unit === "questions",
  JSON.stringify({ first, second })];
});

await check("rename: past entries read the new name by id; Undo puts the old name back", async () => {
  const typeId = first.activity_type.id;
  const ren = await r(ME, "public.rename_prep_activity_type($1, 'Mock interviews')", [typeId]);
  const names = (await as(ME, "select t.name from public.prep_entries e join public.prep_activity_types t on t.id = e.activity_type_id where e.deleted_at is null")).map((x) => x.name);
  const u = await r(ME, "public.undo_action($1)", [ren.action_id]);
  const back = (await one(ME, "select name from public.prep_activity_types where id = $1", [typeId])).name;
  return [ren.status === "saved" && names.length === 2 && names.every((n) => n === "Mock interviews") && u.status === "done" && back === "Interview practice",
    JSON.stringify({ names, back })];
});

await check("archive: entries stay; logging that name again unarchives it", async () => {
  const typeId = first.activity_type.id;
  await r(ME, "public.archive_prep_activity_type($1)", [typeId]);
  const kept = (await one(ME, "select count(*)::int as n from public.prep_entries where activity_type_id = $1 and deleted_at is null", [typeId])).n;
  const again = await r(ME, "public.log_prep_entry('2026-12-22', p_activity_name => 'Interview Practice')");
  const t = await one(ME, "select * from public.prep_activity_types where id = $1", [typeId]);
  return [kept === 2 && again.status === "saved" && again.activity_type.id === typeId && t.archived_at === null && again.action_ids.length === 2,
    JSON.stringify({ kept, again })];
});

await check("conflicting names, bad amounts and a unit without an amount are refused", async () => {
  const b = (await r(ME, "public.add_prep_activity_type('Role research')")).row;
  const outs = [
    await r(ME, "public.add_prep_activity_type(' role RESEARCH ')"),
    await r(ME, "public.rename_prep_activity_type($1, 'interview practice')", [b.id]),
    await r(ME, "public.log_prep_entry('2026-12-22', $1, p_unit => 'pages')", [b.id]),
    await r(ME, "public.log_prep_entry('2026-12-22', $1, p_quantity => 0)", [b.id]),
    await r(ME, "public.log_prep_entry('2026-12-22')"),
  ];
  return [outs[0].status === "conflict" && outs[1].status === "conflict" && outs.slice(2).every((o) => o.status === "invalid"), JSON.stringify(outs)];
});

await check("reorder: the whole list, each moved row logged; one Undo puts it back", async () => {
  const before = (await as(ME, "select id from public.prep_activity_types where deleted_at is null order by position")).map((x) => x.id);
  const out = await r(ME, "public.reorder_prep_activity_types($1::uuid[])", [[...before].reverse()]);
  const mid = (await as(ME, "select id from public.prep_activity_types where deleted_at is null order by position")).map((x) => x.id);
  const partial = await r(ME, "public.reorder_prep_activity_types($1::uuid[])", [[before[0]]]);
  const u = await undoAll(ME, out);
  const after = (await as(ME, "select id from public.prep_activity_types where deleted_at is null order by position")).map((x) => x.id);
  return [out.action_ids.length === 2 && mid.join() === [...before].reverse().join() && partial.status === "invalid" && u.status === "done" && after.join() === before.join(),
    JSON.stringify({ before, mid, after })];
});

await check("update and remove an entry, each undone", async () => {
  const upd = await r(ME, "public.update_prep_entry($1, '2026-12-19', $2, 45, null, null, 'new notes', 'https://x.test', null)", [first.row.id, first.activity_type.id]);
  const mid = await one(ME, "select * from public.prep_entries where id = $1", [first.row.id]);
  const rm = await r(ME, "public.remove_prep_entry($1)", [first.row.id]);
  const gone = await one(ME, "select deleted_at from public.prep_entries where id = $1", [first.row.id]);
  await r(ME, "public.undo_action($1)", [rm.action_id]);
  await r(ME, "public.undo_action($1)", [upd.action_id]);
  const back = await one(ME, "select * from public.prep_entries where id = $1", [first.row.id]);
  return [day(mid.logical_date) === "2026-12-19" && mid.resources === "https://x.test" && gone.deleted_at !== null && back.deleted_at === null
    && back.notes === "  Asked about\nteams. " && back.duration_minutes === 30, JSON.stringify({ mid, back })];
});

// ---- Another user ----
await check("another user sees none of it and every function answers not_found for my ids", async () => {
  const seen = await one(OTHER, "select (select count(*) from public.interview_events)::int a, (select count(*) from public.interview_event_changes)::int b, (select count(*) from public.prep_activity_types)::int c, (select count(*) from public.prep_entries)::int d, (select count(*) from public.interview_event_opportunities() where callback_id <> $1)::int e", [otherCb.id]);
  const outs = {
    update: await r(OTHER, "public.update_interview_event($1, null, null, null, null, null)", [linkedCb.id]),
    resched: await r(OTHER, "public.reschedule_interview_event($1, '2027-01-01')", [linkedCb.id]),
    cancel: await r(OTHER, "public.set_interview_event_status($1, 'canceled')", [linkedCb.id]),
    link: await r(OTHER, "public.link_interview_event($1, $2)", [linkedCb.id, otherApp.id]),
    linkMine: await r(OTHER, "public.link_interview_event($1, $2)", [otherCb.id, applied.id]),
    reminder: await r(OTHER, "public.set_interview_event_reminder($1, 'x')", [linkedCb.id]),
    schedule: await r(OTHER, "public.schedule_interview_event('X', 'Interview', $1, p_record_id => $2)", [FUTURE, applied.id]),
    rename: await r(OTHER, "public.rename_prep_activity_type($1, 'x')", [first.activity_type.id]),
    archive: await r(OTHER, "public.archive_prep_activity_type($1)", [first.activity_type.id]),
    log: await r(OTHER, "public.log_prep_entry('2026-12-22', $1)", [first.activity_type.id]),
    logOpp: await r(OTHER, "public.log_prep_entry('2026-12-22', p_activity_name => 'x', p_record_id => $1)", [applied.id]),
    updateEntry: await r(OTHER, "public.update_prep_entry($1, '2026-12-19', $2, null, null, null, null, null, null)", [first.row.id, first.activity_type.id]),
    remove: await r(OTHER, "public.remove_prep_entry($1)", [first.row.id]),
  };
  return [Object.values(seen).every((n) => n === 0) && Object.values(outs).every((o) => o.status === "not_found"), JSON.stringify({ seen, outs })];
});

await check("direct inserts naming another user's callback, event, reminder, type or opportunity are refused", async () => {
  const myEvent = await event(ME, sched.callback.id);
  const a = await fails(OTHER, "insert into public.interview_events (callback_id) values ($1)", [linkedCb.id]);
  const b = await fails(OTHER, "insert into public.interview_event_changes (event_id, callback_id, change) values ($1, $2, 'canceled')", [myEvent.id, sched.callback.id]);
  const c = await fails(OTHER, "insert into public.interview_events (callback_id, reminder_id) values ($1, $2)", [otherCb.id, rem.reminder.id]);
  const d = await fails(OTHER, "insert into public.interview_events (callback_id, opportunity_id) values ($1, $2)", [otherCb.id, applied.id]);
  const e = await fails(OTHER, "insert into public.prep_entries (logical_date, activity_type_id) values ('2026-12-22', $1)", [first.activity_type.id]);
  const f = await fails(OTHER, "insert into public.prep_activity_types (user_id, name, position) values ($1, 'x', 1)", [ME]);
  const g = await fails(OTHER, "update public.interview_events set status = 'canceled' where callback_id = $1 returning id", [linkedCb.id]).then(async (x) => x ?? (await event(ME, linkedCb.id)).status);
  return [a && b && c && d && e && f && g !== "canceled", JSON.stringify({ a, b, c, d, e, f, g })];
});

await check("anon can't call the functions or read the tables", async () => {
  const a = await fails(null, "select public.interview_event_opportunities()", [], "anon");
  const b = await fails(null, "select * from public.prep_entries", [], "anon");
  const c = await fails(null, "select public.log_prep_entry('2026-12-22', p_activity_name => 'x')", [], "anon");
  return [a && b && c, JSON.stringify({ a, b, c })];
});

await check("callback_counts still counts per kind over callbacks (a canceled event still counts there)", async () => {
  const counts = await as(ME, "select * from public.callback_counts order by kind");
  return [counts.some((c) => c.kind === "Interview") && counts.some((c) => c.kind === "OA"), JSON.stringify(counts)];
});

await check("account deletion deletes every new row", async () => {
  const x = await r(OTHER, "public.schedule_interview_event('Umbrella', 'Interview', $1, '09:00', 'UTC')", [FUTURE]);
  await r(OTHER, "public.set_interview_event_reminder($1, 'r')", [x.callback.id]);
  await r(OTHER, "public.log_prep_entry('2026-12-22', p_activity_name => 'Skill practice')");
  const counts = (await as(null, "select public.delete_account_rows($1) as r", [OTHER], "service_role"))[0].r;
  return [counts.interview_events === 1 && counts.interview_event_changes === 1 && counts.prep_entries === 1 && counts.prep_activity_types === 1, JSON.stringify(counts)];
});

await check("the demo reset, one table per transaction, gets through events, history and prep", async () => {
  const deleted = await resetDemoUser({
    deleteRows: async (table, { user_id }) => (await as(null, `with d as (delete from public.${table} where user_id = $1 returning 1) select count(*)::int as n from d`, [user_id], "service_role"))[0].n,
  }, ME);
  return [deleted.interview_events > 0 && deleted.interview_event_changes > 0 && deleted.prep_entries > 0 && deleted.prep_activity_types > 0, JSON.stringify(deleted)];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
