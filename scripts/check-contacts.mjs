// Checks 20261224220000_contacts on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-contacts.mjs
//
// Contacts added, edited, archived and removed; one contact linked to two opportunities, a
// second live link refused, a link to a saved role surviving applying; conversations logged,
// edited and removed; a follow-up set (an ordinary reminder) and completed, leaving no next
// action and other reminders untouched; removing a contact dismisses its open follow-up and one
// Undo restores both; archiving leaves the follow-up open; every write's Undo; another user can't
// read, link or write any of it. Exits 1 if any check fails. tests/db/contacts.sql checks the same
// once the migration is applied.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";

const MIGRATION = "20261224220000_contacts.sql";
const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OTHER = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";
const TODAY = "2026-12-24";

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

// A saved role and an application from before the migration: links made after it must follow them.
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);
const saved = (await r(ME, "public.add_application_reminder('Acme', 'Nurse', '2026-12-01')")).row;
const applied = (await r(ME, "public.save_application('Globex', 'Teacher', '2026-12-02', 'Applied', null)")).row;
const otherApp = (await r(OTHER, "public.save_application('Initech', 'Chef', '2026-12-02', 'Applied', null)")).row;
const unrelated = (await r(ME, "public.add_reminder('Renew passport', '2027-01-10', $1)", [TODAY])).row;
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
const contact = (sub, id) => one(sub, "select * from public.contacts where id = $1", [id]);
const reminder = (sub, id) => one(sub, "select * from public.reminders where id = $1", [id]);
const undoAll = (sub, out) => r(sub, "public.undo_actions($1::uuid[], $2::uuid)", [[...out.action_ids].reverse(), out.action_id]);
const add = (sub, name, more = {}) => r(sub,
  "public.add_contact($1, p_organization => $2, p_role => $3, p_kind => $4, p_email => $5, p_phone => $6, p_link => $7, p_notes => $8)",
  [name, more.organization ?? null, more.role ?? null, more.kind ?? null, more.email ?? null, more.phone ?? null, more.link ?? null, more.notes ?? null]);
/** The contact's open follow-up, as the app derives it: its reminder while not done or dismissed. */
const nextAction = async (sub, id) => (await one(sub,
  "select r.* from public.contacts c join public.reminders r on r.id = c.reminder_id where c.id = $1 and r.done_at is null and r.deleted_at is null", [id])) ?? null;

// ---- Contacts ----
let sam;
await check("add a contact: trimmed, blanks become null, notes verbatim", async () => {
  const out = await add(ME, "  Sam Rivera ", { organization: " Acme ", role: "", kind: "recruiter", email: " sam@acme.test ", notes: "  met at the fair\n" });
  sam = out.row;
  return [out.status === "saved" && sam.name === "Sam Rivera" && sam.organization === "Acme" && sam.role === null && sam.kind === "recruiter"
    && sam.email === "sam@acme.test" && sam.notes === "  met at the fair\n" && out.action_ids.length === 1 && out.action_id === out.action_ids[0], JSON.stringify(out)];
});

await check("a contact needs only a name (a friend with no organization)", async () => {
  const out = await add(ME, "Jo");
  return [out.status === "saved" && out.row.organization === null && out.row.kind === null, JSON.stringify(out)];
});

await check("bad fields are refused with a sentence, nothing written", async () => {
  const before = (await one(ME, "select count(*)::int as n from public.contacts")).n;
  const outs = [
    await add(ME, "   "), await add(ME, "x".repeat(201)), await add(ME, "A", { kind: "lead" }), await add(ME, "A", { email: "not an email" }),
    await add(ME, "A", { phone: "call me" }), await add(ME, "A", { link: "has space.com" }), await add(ME, "A", { notes: "x".repeat(20001) }),
  ];
  const after = (await one(ME, "select count(*)::int as n from public.contacts")).n;
  return [outs.every((o) => o.status === "invalid" && o.detail) && before === after, JSON.stringify(outs)];
});

await check("Undo of an add soft-deletes the contact", async () => {
  const out = await add(ME, "Temp");
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  return [u.status === "done" && (await contact(ME, out.row.id)).deleted_at, JSON.stringify(u)];
});

await check("edit saves every field as given; unchanged is no action; Undo restores", async () => {
  const out = await r(ME, "public.update_contact($1, 'Sam Rivera', 'Acme', 'Talent partner', 'recruiter', 'sam@acme.test', '+1 (555) 010-2000', 'linkedin.com/in/sam', null)", [sam.id]);
  const same = await r(ME, "public.update_contact($1, 'Sam Rivera', 'Acme', 'Talent partner', 'recruiter', 'sam@acme.test', '+1 (555) 010-2000', 'linkedin.com/in/sam', null)", [sam.id]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const back = await contact(ME, sam.id);
  return [out.status === "saved" && out.row.notes === null && out.row.role === "Talent partner" && same.action_id === null
    && u.status === "done" && back.role === null && back.notes === sam.notes, JSON.stringify({ out, same, back })];
});

// ---- Links ----
let linkSaved, linkApplied;
await check("one contact linked to two opportunities; Undo of a link soft-deletes it", async () => {
  const a = await r(ME, "public.link_contact_opportunity($1, $2, 'recruiter')", [sam.id, saved.id]);
  const b = await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, applied.id]);
  linkSaved = a.row;
  linkApplied = b.row;
  const u = await r(ME, "public.undo_action($1)", [b.action_id]);
  const gone = (await one(ME, "select deleted_at from public.contact_opportunities where id = $1", [b.row.id])).deleted_at;
  const again = await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, applied.id]);
  linkApplied = again.row;
  const live = (await one(ME, "select count(*)::int as n from public.contact_opportunities where contact_id = $1 and deleted_at is null", [sam.id])).n;
  return [a.status === "saved" && a.row.opportunity_id === saved.id && a.row.relationship === "recruiter" && b.status === "saved"
    && u.status === "done" && gone && again.status === "saved" && again.row.id === b.row.id && live === 2, JSON.stringify({ a, b, again, live })];
});

await check("a second live link to the same opportunity is refused as already_linked, no action, no row", async () => {
  const before = (await one(ME, "select count(*)::int as n from public.actions")).n;
  const out = await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, saved.id]);
  const after = (await one(ME, "select count(*)::int as n from public.actions")).n;
  const rows = (await one(ME, "select count(*)::int as n from public.contact_opportunities where contact_id = $1", [sam.id])).n;
  return [out.status === "already_linked" && out.row.id === linkSaved.id && before === after && rows === 2, JSON.stringify(out)];
});

await check("a direct insert of a duplicate live link fails on the unique index", async () => {
  const e = await fails(ME, "insert into public.contact_opportunities (contact_id, opportunity_id) values ($1, $2)", [sam.id, saved.id]);
  return [e === "23505", e];
});

let appliedFromSaved;
await check("a link to a saved role survives applying: same opportunity id, listed from either record", async () => {
  appliedFromSaved = (await r(ME, "public.apply_application_reminder($1, '2026-12-05')", [saved.id])).row;
  const viaApp = await as(ME, "select * from public.list_opportunity_contacts($1)", [appliedFromSaved.id]);
  const viaSaved = await as(ME, "select * from public.list_opportunity_contacts($1)", [saved.id]);
  const opp = await r(ME, "public.opportunity_id($1)", [appliedFromSaved.id]);
  const dup = await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, appliedFromSaved.id]);
  return [opp === saved.id && viaApp.length === 1 && viaApp[0].id === linkSaved.id && viaSaved.length === 1 && dup.status === "already_linked",
    JSON.stringify({ opp, viaApp, viaSaved, dup })];
});

await check("relationship note: edit, clear, Undo", async () => {
  const out = await r(ME, "public.set_contact_link_relationship($1, ' referred me ')", [linkApplied.id]);
  const same = await r(ME, "public.set_contact_link_relationship($1, 'referred me')", [linkApplied.id]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const back = (await one(ME, "select relationship from public.contact_opportunities where id = $1", [linkApplied.id])).relationship;
  return [out.row.relationship === "referred me" && same.action_id === null && u.status === "done" && back === null, JSON.stringify({ out, back })];
});

await check("unlink is soft and undoable; linking again brings the same row back", async () => {
  const out = await r(ME, "public.unlink_contact_opportunity($1)", [linkApplied.id]);
  const listed = await as(ME, "select * from public.list_opportunity_contacts($1)", [applied.id]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const relisted = await as(ME, "select * from public.list_opportunity_contacts($1)", [applied.id]);
  return [out.row.deleted_at && listed.length === 0 && u.status === "done" && relisted.length === 1 && relisted[0].id === linkApplied.id, JSON.stringify({ out, u })];
});

await check("removing the application leaves the contact and link rows alone; the opportunity drops out of opportunities_v1", async () => {
  const app2 = (await r(ME, "public.save_application('Hooli', 'Clerk', '2026-12-03', 'Applied', null)")).row;
  const link = (await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, app2.id])).row;
  const before = JSON.stringify(await contact(ME, sam.id));
  await r(ME, "public.delete_application($1)", [app2.id]);
  const after = JSON.stringify(await contact(ME, sam.id));
  const l = await one(ME, "select deleted_at from public.contact_opportunities where id = $1", [link.id]);
  const resolved = await as(ME, "select * from public.resolve_opportunity_ids($1::uuid[])", [[link.opportunity_id]]);
  const inView = (await one(ME, "select count(*)::int as n from public.opportunities_v1 where id = $1", [resolved[0]?.opportunity_id])).n;
  return [before === after && l.deleted_at === null && inView === 0, JSON.stringify({ l, resolved, inView })];
});

// ---- Interactions ----
let chat;
await check("log a conversation (dated, verbatim, optional job); edit it; remove it; Undo each", async () => {
  const a = await r(ME, "public.add_contact_interaction($1, '2026-12-10', 'call', ' Talked about the team ', $2)", [sam.id, saved.id]);
  chat = a.row;
  const e = await r(ME, "public.update_contact_interaction($1, '2026-12-11', 'meeting', ' Talked about the team ', $2)", [chat.id, appliedFromSaved.id]);
  const keptStored = e.row.opportunity_id === saved.id;
  const ue = await r(ME, "public.undo_action($1)", [e.action_id]);
  const backDay = (await one(ME, "select occurred_on::text as d from public.contact_interactions where id = $1", [chat.id])).d;
  const rm = await r(ME, "public.remove_contact_interaction($1)", [chat.id]);
  const urm = await r(ME, "public.undo_action($1)", [rm.action_id]);
  const live = (await one(ME, "select deleted_at from public.contact_interactions where id = $1", [chat.id])).deleted_at;
  return [a.status === "saved" && a.row.summary === " Talked about the team " && a.row.opportunity_id === saved.id && keptStored && e.row.kind === "meeting"
    && ue.status === "done" && backDay === "2026-12-10" && rm.row.deleted_at && urm.status === "done" && live === null, JSON.stringify({ a, e })];
});

await check("an interaction without a job; bad date or kind refused; Undo of the add soft-deletes", async () => {
  const a = await r(ME, "public.add_contact_interaction($1, '2026-12-12', 'message_sent')", [sam.id]);
  const noDate = await r(ME, "public.add_contact_interaction($1, null, 'call')", [sam.id]);
  const badKind = await r(ME, "public.add_contact_interaction($1, '2026-12-12', 'lunch')", [sam.id]);
  const u = await r(ME, "public.undo_action($1)", [a.action_id]);
  return [a.row.opportunity_id === null && a.row.summary === null && noDate.status === "invalid" && badKind.status === "invalid" && u.status === "done", JSON.stringify({ a, noDate, badKind })];
});

await check("last contact is the latest live interaction's date", async () => {
  await r(ME, "public.add_contact_interaction($1, '2026-12-15', 'coffee_chat')", [sam.id]);
  const later = (await r(ME, "public.add_contact_interaction($1, '2026-12-20', 'message_received')", [sam.id])).row;
  await r(ME, "public.remove_contact_interaction($1)", [later.id]);
  const last = (await one(ME, "select max(occurred_on)::text as d from public.contact_interactions where contact_id = $1 and deleted_at is null", [sam.id])).d;
  return [last === "2026-12-15", last];
});

// ---- Follow-ups ----
await check("set a follow-up: an ordinary reminder on Reminders, pointed at by the contact; Undo takes back both", async () => {
  const out = await r(ME, "public.set_contact_follow_up($1, 'Send thank-you note', '2026-12-28', $2)", [sam.id, TODAY]);
  const onList = (await as(ME, "select id from public.open_reminders")).some((x) => x.id === out.reminder.id);
  const pointed = (await contact(ME, sam.id)).reminder_id === out.reminder.id;
  const u = await undoAll(ME, out);
  const rem = await reminder(ME, out.reminder.id);
  const c = await contact(ME, sam.id);
  return [out.status === "saved" && out.action_ids.length === 2 && onList && pointed && u.status === "done" && rem.deleted_at && c.reminder_id === null,
    JSON.stringify({ out, u, c })];
});

let follow;
await check("set → complete (complete_reminder, as Reminders/MCP do): no next action, other reminders untouched", async () => {
  const before = JSON.stringify(await reminder(ME, unrelated.id));
  const out = await r(ME, "public.set_contact_follow_up($1, 'Ask about timeline', '2026-12-30', $2)", [sam.id, TODAY]);
  follow = out.reminder;
  const had = (await nextAction(ME, sam.id))?.id === follow.id;
  const contactBefore = JSON.stringify(await contact(ME, sam.id));
  const done = await r(ME, "public.complete_reminder($1)", [follow.id]);
  const none = (await nextAction(ME, sam.id)) === null;
  const contactAfter = JSON.stringify(await contact(ME, sam.id));
  const after = JSON.stringify(await reminder(ME, unrelated.id));
  const interactions = (await one(ME, "select count(*)::int as n from public.contact_interactions where contact_id = $1 and deleted_at is null", [sam.id])).n;
  return [had && done.status === "saved" && none && contactBefore === contactAfter && before === after && interactions === 2,
    JSON.stringify({ had, none, interactions })];
});

await check("a second follow-up is refused while one is open, allowed once the old one is done", async () => {
  const ok = await r(ME, "public.set_contact_follow_up($1, 'Check in', null, $2)", [sam.id, TODAY]);
  const refused = await r(ME, "public.set_contact_follow_up($1, 'Another', null, $2)", [sam.id, TODAY]);
  follow = ok.reminder;
  return [ok.status === "saved" && ok.reminder.due_date === null && refused.status === "invalid", JSON.stringify({ ok, refused })];
});

await check("change the follow-up's words and date with update_reminder (unchanged function)", async () => {
  const out = await r(ME, "public.update_reminder($1, 'Check in on Monday', '2027-01-04')", [follow.id]);
  return [out.status === "saved" && (await nextAction(ME, sam.id)).body === "Check in on Monday", JSON.stringify(out)];
});

await check("archive leaves links, interactions and the open follow-up as they are; unarchive; Undo", async () => {
  const out = await r(ME, "public.archive_contact($1)", [sam.id]);
  const open = (await as(ME, "select id from public.open_reminders")).some((x) => x.id === follow.id);
  const links = (await as(ME, "select * from public.list_opportunity_contacts($1)", [saved.id])).length;
  const same = await r(ME, "public.archive_contact($1)", [sam.id]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const back = (await contact(ME, sam.id)).archived_at;
  return [out.row.archived_at && open && links === 1 && same.action_id === null && u.status === "done" && back === null, JSON.stringify({ out, open, links })];
});

await check("clear the follow-up: the open reminder is dismissed and the pointer cleared; one Undo restores both", async () => {
  const out = await r(ME, "public.clear_contact_follow_up($1)", [sam.id]);
  const dismissed = (await reminder(ME, follow.id)).deleted_at;
  const u = await undoAll(ME, out);
  const back = (await nextAction(ME, sam.id))?.id === follow.id;
  return [out.action_ids.length === 2 && out.row.reminder_id === null && dismissed && u.status === "done" && back, JSON.stringify({ out, u })];
});

await check("remove a contact: its open follow-up is dismissed in the same step; one Undo restores both", async () => {
  const before = JSON.stringify(await reminder(ME, unrelated.id));
  const liveLinks = async () => (await one(ME, "select count(*)::int as n from public.contact_opportunities where contact_id = $1 and deleted_at is null", [sam.id])).n;
  const linksBefore = await liveLinks();
  const out = await r(ME, "public.remove_contact($1)", [sam.id]);
  const gone = (await contact(ME, sam.id)).deleted_at;
  const off = !(await as(ME, "select id from public.open_reminders")).some((x) => x.id === follow.id);
  const hidden = (await as(ME, "select * from public.list_opportunity_contacts($1)", [saved.id])).length === 0;
  const linkRows = await liveLinks();
  const writes = [
    await r(ME, "public.update_contact($1, 'x', null, null, null, null, null, null, null)", [sam.id]),
    await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, applied.id]),
    await r(ME, "public.add_contact_interaction($1, '2026-12-24', 'call')", [sam.id]),
    await r(ME, "public.set_contact_follow_up($1, 'x', null, $2)", [sam.id, TODAY]),
  ];
  const u = await undoAll(ME, out);
  const c = await contact(ME, sam.id);
  const rem = await reminder(ME, follow.id);
  const after = JSON.stringify(await reminder(ME, unrelated.id));
  return [out.action_ids.length === 2 && gone && off && hidden && linkRows === linksBefore && linkRows > 0 && writes.every((w) => w.status === "not_found")
    && u.status === "done" && c.deleted_at === null && rem.deleted_at === null && rem.done_at === null && before === after,
    JSON.stringify({ out, u, writes })];
});

await check("remove with no open follow-up writes one action", async () => {
  const jo = (await add(ME, "Jo Again")).row;
  const out = await r(ME, "public.remove_contact($1)", [jo.id]);
  return [out.action_ids.length === 1, JSON.stringify(out)];
});

// ---- 9F-06: alongside the jobs' own next actions ----
await check("a contact's follow-up writes never touch a job's next action, and the job's never touch the contact's", async () => {
  const jobRem = (await r(ME, "public.add_reminder('Send portfolio', '2027-01-02', $1)", [TODAY])).row;
  await one(ME, "select public.extension_link_job('application', $1, null, $2, 'manual')", [applied.id, jobRem.id]);
  const job = async () => JSON.stringify([await one(ME, "select * from public.applications where id = $1", [applied.id]), await reminder(ME, jobRem.id)]);
  const before = await job();
  const kim = (await add(ME, "Kim Park", { organization: "Globex" })).row;
  await r(ME, "public.link_contact_opportunity($1, $2)", [kim.id, applied.id]);
  const set1 = await r(ME, "public.set_contact_follow_up($1, 'Ask Kim about the team', '2027-01-03', $2)", [kim.id, TODAY]);
  await r(ME, "public.update_reminder($1, 'Ask Kim about the team lead', '2027-01-05')", [set1.reminder.id]);
  await r(ME, "public.complete_reminder($1)", [set1.reminder.id]);
  const set2 = await r(ME, "public.set_contact_follow_up($1, 'Thank Kim', null, $2)", [kim.id, TODAY]);
  const cleared = await r(ME, "public.clear_contact_follow_up($1)", [kim.id]);
  await undoAll(ME, cleared);
  const removed = await r(ME, "public.remove_contact($1)", [kim.id]);
  await undoAll(ME, removed);
  const afterContactWrites = await job();
  const kimBefore = JSON.stringify(await contact(ME, kim.id));
  const jobDone = await r(ME, "public.complete_reminder($1)", [jobRem.id]);
  const kimOpen = (await nextAction(ME, kim.id))?.id === set2.reminder.id;
  const kimAfter = JSON.stringify(await contact(ME, kim.id));
  return [before === afterContactWrites && jobDone.status === "saved" && kimOpen && kimBefore === kimAfter,
    JSON.stringify({ same: before === afterContactWrites, kimOpen })];
});

await check("two saved roles one application absorbed are one job: linking from the second is already_linked", async () => {
  const a = (await r(ME, "public.add_application_reminder('Umbrella', 'Analyst', '2026-12-01')")).row;
  // add_application_reminder refuses a second open one, so the second is inserted directly.
  const b = await one(ME, "insert into public.application_reminders (noted_date, company, position) values ('2026-12-02', 'Umbrella', 'Analyst') returning *");
  const app = (await r(ME, "public.save_application('Umbrella', 'Analyst', '2026-12-10', 'Applied', null)")).row;
  const ids = await one(ME, "select public.opportunity_id($1) a, public.opportunity_id($2) b, public.opportunity_id($3) app", [a.id, b.id, app.id]);
  const lee = (await add(ME, "Lee")).row;
  const first = await r(ME, "public.link_contact_opportunity($1, $2)", [lee.id, a.id]);
  const second = await r(ME, "public.link_contact_opportunity($1, $2)", [lee.id, b.id]);
  const third = await r(ME, "public.link_contact_opportunity($1, $2)", [lee.id, app.id]);
  const listed = await as(ME, "select * from public.list_opportunity_contacts($1)", [app.id]);
  const rows = (await one(ME, "select count(*)::int as n from public.contact_opportunities where contact_id = $1", [lee.id])).n;
  return [ids.a === ids.b && ids.b === ids.app && first.status === "saved" && second.status === "already_linked" && third.status === "already_linked"
    && listed.length === 1 && rows === 1, JSON.stringify({ ids, first: first.status, second: second.status, third: third.status, rows })];
});

// ---- Isolation ----
await check("another user can't read any contact row", async () => {
  const n = await one(OTHER, `select (select count(*) from public.contacts)::int as c, (select count(*) from public.contact_opportunities)::int as l,
    (select count(*) from public.contact_interactions)::int as i`);
  const list = await as(OTHER, "select * from public.list_opportunity_contacts($1)", [saved.id]);
  const resolved = await as(OTHER, "select * from public.resolve_opportunity_ids($1::uuid[])", [[saved.id]]);
  return [n.c === 0 && n.l === 0 && n.i === 0 && list.length === 0 && resolved.length === 0, JSON.stringify({ n, list, resolved })];
});

await check("every write function treats another user's ids as not found", async () => {
  const outs = {
    update: await r(OTHER, "public.update_contact($1, 'x', null, null, null, null, null, null, null)", [sam.id]),
    archive: await r(OTHER, "public.archive_contact($1)", [sam.id]),
    remove: await r(OTHER, "public.remove_contact($1)", [sam.id]),
    setFollow: await r(OTHER, "public.set_contact_follow_up($1, 'x', null, $2)", [sam.id, TODAY]),
    clearFollow: await r(OTHER, "public.clear_contact_follow_up($1)", [sam.id]),
    linkTheirContact: await r(OTHER, "public.link_contact_opportunity($1, $2)", [sam.id, otherApp.id]),
    linkTheirOpportunity: await r(ME, "public.link_contact_opportunity($1, $2)", [sam.id, otherApp.id]),
    relationship: await r(OTHER, "public.set_contact_link_relationship($1, 'x')", [linkSaved.id]),
    unlink: await r(OTHER, "public.unlink_contact_opportunity($1)", [linkSaved.id]),
    addInteraction: await r(OTHER, "public.add_contact_interaction($1, '2026-12-24', 'call')", [sam.id]),
    interactionTheirJob: await r(ME, "public.add_contact_interaction($1, '2026-12-24', 'call', null, $2)", [sam.id, otherApp.id]),
    updateInteraction: await r(OTHER, "public.update_contact_interaction($1, '2026-12-24', 'call', null, null)", [chat.id]),
    removeInteraction: await r(OTHER, "public.remove_contact_interaction($1)", [chat.id]),
  };
  const mine = await contact(ME, sam.id);
  return [Object.values(outs).every((o) => o.status === "not_found") && mine.deleted_at === null && mine.archived_at === null, JSON.stringify(outs)];
});

await check("direct writes naming another user's contact, reminder or opportunity are refused", async () => {
  const theirs = (await add(OTHER, "Theirs")).row;
  const theirReminder = (await r(OTHER, "public.add_reminder('theirs', null, $1)", [TODAY])).row;
  const a = await fails(ME, "insert into public.contact_opportunities (contact_id, opportunity_id) values ($1, $2)", [theirs.id, applied.id]);
  const b = await fails(ME, "insert into public.contact_opportunities (contact_id, opportunity_id) values ($1, $2)", [sam.id, otherApp.id]);
  const c = await fails(ME, "insert into public.contact_interactions (contact_id, occurred_on, kind, opportunity_id) values ($1, '2026-12-24', 'call', $2)", [sam.id, otherApp.id]);
  const d = await fails(ME, "update public.contacts set reminder_id = $2 where id = $1", [sam.id, theirReminder.id]);
  const e = await fails(OTHER, "insert into public.contacts (user_id, name) values ($1, 'x')", [ME]);
  const f = await fails(ME, "update public.contact_opportunities set opportunity_id = $2 where id = $1", [linkSaved.id, applied.id]);
  const g = await fails(ME, "delete from public.contacts where id = $1", [sam.id]);
  return [a && b && c && d && e && f && g, JSON.stringify({ a, b, c, d, e, f, g })];
});

await check("anon can't call the functions or read the tables", async () => {
  const a = await fails(null, "select public.add_contact('x')", [], "anon");
  const b = await fails(null, "select * from public.contacts", [], "anon");
  return [a && b, JSON.stringify({ a, b })];
});

await check("undoable_table lists the contact tables and keeps 9E's and the library's", async () => {
  const t = await one(null, `select public.undoable_table('contacts') a, public.undoable_table('contact_opportunities') b, public.undoable_table('contact_interactions') c,
    public.undoable_table('interview_events') d, public.undoable_table('prep_entries') e, public.undoable_table('opportunity_documents') f`, [], "service_role");
  return [Object.values(t).every(Boolean), JSON.stringify(t)];
});

await check("account deletion deletes every contact row (the reminders reference doesn't block it)", async () => {
  const counts = (await as(null, "select public.delete_account_rows($1) as r", [ME], "service_role"))[0].r;
  return [counts.contacts > 0 && counts.contact_opportunities > 0 && counts.contact_interactions > 0 && counts.reminders > 0, JSON.stringify(counts)];
});

await check("the demo reset, one table per transaction, gets past contacts → reminders", async () => {
  const c = (await add(OTHER, "Demo")).row;
  await r(OTHER, "public.set_contact_follow_up($1, 'x', null, $2)", [c.id, TODAY]);
  await r(OTHER, "public.link_contact_opportunity($1, $2)", [c.id, otherApp.id]);
  await r(OTHER, "public.add_contact_interaction($1, '2026-12-24', 'call')", [c.id]);
  const deleted = await resetDemoUser({
    deleteRows: async (table, { user_id }) => (await as(null, `with d as (delete from public.${table} where user_id = $1 returning 1) select count(*)::int as n from d`, [user_id], "service_role"))[0].n,
  }, OTHER);
  return [deleted.contacts === 2 && deleted.contact_opportunities === 1 && deleted.contact_interactions === 1, JSON.stringify(deleted)];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
