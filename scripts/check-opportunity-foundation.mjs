// Checks 20261223141700_opportunity_foundation and 20261223141800_neutral_status_seed on a local
// copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-opportunity-foundation.mjs
//
// An account made before the migrations (the old 'OA Stage' seed, a custom status, a renamed
// starting status, to-apply rows, applied rows, callbacks linked and not, a resume snapshot, a
// removed application) keeps every status and row, and reads back as opportunities whose ID is
// the to-apply row's from capture through closure; Undo of a status action logged before the
// migration still works; a user sees none of another user's opportunities or stage choices;
// and an account made after it starts with neutral statuses and can take an opportunity from
// saved to accepted. Exits 1 if any check fails. tests/db/opportunity_foundation.sql checks the
// same once the migrations are applied.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261223141700_opportunity_foundation.sql";
const OLD = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const FRIEND = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";
const FRESH = "0a1a1a1a-0a1a-4a1a-8a1a-0a1a1a1a1a1a";

const db = await openLocalDb();
async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, `select ${sql} as r`, params)).r;

// ==== Before: an account with the shapes real accounts have ================================
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'old@example.com'), ($2, 'friend@example.com')", [OLD, FRIEND]);

const statusId = async (sub, name) => (await one(sub, "select id from public.application_statuses where name = $1 and deleted_at is null", [name])).id;
await r(OLD, "public.add_application_status('Ghosted')");
const renamed = await r(OLD, "public.rename_application_status($1, 'Onsite')", [await statusId(OLD, "Interview")]);

// Captured, then applied, then moved through two stages.
const capturedId = (await r(OLD, "public.add_application_reminder('Acme', 'Analyst', '2026-11-01')")).row.id;
const applied = (await r(OLD, "public.apply_application_reminder($1, '2026-11-03')", [capturedId])).row;
await r(OLD, "public.update_application($1, 'Acme', 'Analyst', '2026-11-03', 'OA Stage', null)", [applied.id]);
await r(OLD, "public.update_application($1, 'Acme', 'Analyst', '2026-11-03', 'Onsite', null)", [applied.id]);
// Applied directly, with statuses the user made or that no list row has.
const ghosted = (await r(OLD, "public.save_application('Globex', 'Clerk', '2026-10-01', 'Ghosted', null)")).row;
const rejected = (await r(OLD, "public.save_application('Initech', 'Nurse', '2026-10-02', 'Rejected', null)")).row;
const freeText = (await r(OLD, "public.save_application('Hooli', 'Cook', '2026-10-03', 'Waiting on HR', null)")).row;
const removed = (await r(OLD, "public.save_application('Umbrella', 'Chef', '2026-10-04', 'Applied', null)")).row;
await r(OLD, "public.delete_application($1)", [removed.id]);
// Still to apply, with a resume snapshot.
const openId = (await r(OLD, "public.add_application_reminder('Stark', 'Teacher', '2026-11-05')")).row.id;
await as(OLD, "insert into public.application_resumes (reminder_id, tex, tex_hash) values ($1, 'x', 'h1')", [openId]);
// One callback the company name links, one it can't.
const linkedCb = (await r(OLD, "public.log_callback('2026-11-06', 'Acme', 'Interview')")).row;
const looseCb = (await r(OLD, "public.log_callback('2026-11-06', 'Nobody Inc', 'Recruiter')")).row;

const statusesBefore = await as(OLD, "select id, name, key, position, deleted_at from public.application_statuses order by position");
const appsBefore = await as(OLD, "select id, status, deleted_at from public.applications order by id");

await applyMigrations(db, { from: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'fresh@example.com')", [FRESH]);

// ==== Checks ===============================================================================
const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);
const opp = async (sub, id) => one(sub, "select * from public.opportunities_v1 where id = $1", [id]);
const opps = async (sub) => as(sub, "select * from public.opportunities_v1 order by organization");

await check("an existing account keeps every status and application exactly", async () => {
  const s = await as(OLD, "select id, name, key, position, deleted_at from public.application_statuses order by position");
  const a = await as(OLD, "select id, status, deleted_at from public.applications order by id");
  return [JSON.stringify(s) === JSON.stringify(statusesBefore) && JSON.stringify(a) === JSON.stringify(appsBefore), JSON.stringify(s)];
});

await check("Undo of a status rename logged before the migration still works", async () => {
  const u = await r(OLD, "public.undo_actions($1::uuid[], $2::uuid)", [renamed.action_ids, renamed.action_ids[0]]);
  const name = (await one(OLD, "select name from public.application_statuses where key = 'interview'")).name;
  return [u.status === "done" && name === "Interview", JSON.stringify({ u, name })];
});
// The rest expects the owner's label back.
await r(OLD, "public.rename_application_status($1, 'Onsite')", [(await one(OLD, "select id from public.application_statuses where key = 'interview'")).id]);

await check("an application that came from a to-apply row keeps the to-apply row's ID", async () => {
  const o = await opp(OLD, capturedId);
  return [o?.application_id === applied.id && o.to_apply_id === capturedId && day(o.captured_on) === "2026-11-01" && day(o.applied_on) === "2026-11-03", JSON.stringify(o)];
});

await check("a renamed starting status keeps its stage (Onsite is still interview)", async () => {
  const o = await opp(OLD, capturedId);
  return [o.status_label === "Onsite" && o.stage === "interview", JSON.stringify(o)];
});

await check("a custom status has no stage until the user picks one; free text has none", async () => {
  const g = await opp(OLD, ghosted.id);
  const f = await opp(OLD, freeText.id);
  return [g.status_label === "Ghosted" && g.stage === null && f.status_label === "Waiting on HR" && f.stage === null, JSON.stringify({ g, f })];
});

await check("Rejected reads as closed, reason rejected", async () => {
  const o = await opp(OLD, rejected.id);
  return [o.stage === "closed" && o.closure_reason === "rejected", JSON.stringify(o)];
});

await check("a to-apply row not yet applied is a saved opportunity under its own ID", async () => {
  const o = await opp(OLD, openId);
  return [o.stage === "saved" && o.application_id === null && o.to_apply_id === openId && o.status_label === null, JSON.stringify(o)];
});

await check("a removed application is not an opportunity", async () => {
  const all = await opps(OLD);
  return [!all.some((o) => o.application_id === removed.id) && all.length === 5, JSON.stringify(all.map((o) => o.organization))];
});

await check("opportunity_id resolves applications, to-apply rows and callbacks to one ID", async () => {
  const a = await r(OLD, "public.opportunity_id($1)", [applied.id]);
  const t = await r(OLD, "public.opportunity_id($1)", [capturedId]);
  const c = (await one(OLD, "select public.opportunity_id(application_id) as r from public.callbacks where id = $1", [linkedCb.id])).r;
  const loose = (await one(OLD, "select application_id from public.callbacks where id = $1", [looseCb.id])).application_id;
  const d = await r(OLD, "public.opportunity_id($1)", [ghosted.id]);
  return [a === capturedId && t === capturedId && c === capturedId && loose === null && d === ghosted.id, JSON.stringify({ a, t, c, loose, d })];
});

await check("a picked stage and closure reason apply to every application on that status", async () => {
  const set = await r(OLD, "public.set_application_status_stage($1, 'closed', 'no_response')", [await statusId(OLD, "Ghosted")]);
  const o = await opp(OLD, ghosted.id);
  return [set.status === "saved" && o.stage === "closed" && o.closure_reason === "no_response", JSON.stringify({ set, o })];
});

await check("Undo of a stage choice puts back no stage; setting it again revives the row", async () => {
  const id = await statusId(OLD, "Ghosted");
  const last = (await one(OLD, "select id from public.actions where table_name = 'application_status_stages' order by created_at desc limit 1")).id;
  const u = await r(OLD, "public.undo_action($1)", [last]);
  const after = await opp(OLD, ghosted.id);
  const again = await r(OLD, "public.set_application_status_stage($1, 'closed', 'withdrawn')", [id]);
  const rows = (await one(OLD, "select count(*)::int as n from public.application_status_stages")).n;
  return [u.status === "done" && after.stage === null && again.status === "saved" && rows === 1, JSON.stringify({ u, after, again, rows })];
});

await check("a stage choice overrides a starting status's default, and clearing it restores the default", async () => {
  const id = await statusId(OLD, "Rejected");
  await r(OLD, "public.set_application_status_stage($1, 'closed', 'withdrawn')", [id]);
  const over = await opp(OLD, rejected.id);
  await r(OLD, "public.set_application_status_stage($1, null)", [id]);
  const cleared = await opp(OLD, rejected.id);
  return [over.closure_reason === "withdrawn" && cleared.closure_reason === "rejected", JSON.stringify({ over, cleared })];
});

await check("invalid stage choices are refused", async () => {
  const id = await statusId(OLD, "Applied");
  const bad = await r(OLD, "public.set_application_status_stage($1, 'phone screen')", [id]);
  const reasonOpen = await r(OLD, "public.set_application_status_stage($1, 'offer', 'accepted')", [id]);
  const badReason = await r(OLD, "public.set_application_status_stage($1, 'closed', 'ghosted')", [id]);
  return [bad.status === "invalid" && reasonOpen.status === "invalid" && badReason.status === "invalid", JSON.stringify({ bad, reasonOpen, badReason })];
});

await check("the same ID survives capture, application, stages, closure and Undo of applying", async () => {
  const id = (await r(OLD, "public.add_application_reminder('Wayne', 'Driver', '2026-12-01')")).row.id;
  const seen = [await opp(OLD, id)];
  const app = await r(OLD, "public.apply_application_reminder($1, '2026-12-02')", [id]);
  const actions = [app.action_id];
  seen.push(await opp(OLD, id));
  for (const s of ["OA Stage", "Onsite", "Offer", "Rejected"]) {
    actions.push((await r(OLD, "public.update_application($1, 'Wayne', 'Driver', '2026-12-02', $2, null)", [app.row.id, s])).action_id);
    seen.push(await opp(OLD, id));
  }
  const stages = seen.map((o) => o?.stage);
  const sameApp = seen.slice(1).every((o) => o?.application_id === app.row.id);
  // Undo each write, newest first, down to the apply itself.
  for (const a of actions.reverse()) await r(OLD, "public.undo_action($1)", [a]);
  const back = await opp(OLD, id);
  return [
    JSON.stringify(stages) === JSON.stringify(["saved", "applied", "assessment", "interview", "offer", "closed"]) && sameApp
      && back?.stage === "saved" && back.application_id === null,
    JSON.stringify({ stages, back }),
  ];
});

// ==== Cross-user ===========================================================================
await check("another user sees none of the opportunities", async () => {
  const all = await opps(FRIEND);
  return [all.length === 0, JSON.stringify(all)];
});

await check("another user's IDs resolve to nothing", async () => {
  const a = await r(FRIEND, "public.opportunity_id($1)", [applied.id]);
  const t = await r(FRIEND, "public.opportunity_id($1)", [openId]);
  return [a === null && t === null, JSON.stringify({ a, t })];
});

await check("another user can't set, read or write stage choices on someone else's status", async () => {
  const id = await statusId(OLD, "Ghosted");
  const set = await r(FRIEND, "public.set_application_status_stage($1, 'offer')", [id]);
  const seen = (await one(FRIEND, "select count(*)::int as n from public.application_status_stages")).n;
  let insert = "allowed";
  try {
    await as(FRIEND, "insert into public.application_status_stages (user_id, status_id, stage) values ($1, $2, 'offer')", [OLD, id]);
  } catch (e) {
    insert = e.message;
  }
  const changed = await as(FRIEND, "update public.application_status_stages set stage = 'offer' returning id");
  const ghost = await opp(OLD, ghosted.id);
  return [set.status === "not_found" && seen === 0 && insert !== "allowed" && changed.length === 0 && ghost.closure_reason === "withdrawn",
    JSON.stringify({ set, seen, insert, changed, ghost })];
});

await check("an existing account's status list is not reseeded", async () => {
  const names = (await as(FRIEND, "select name from public.application_statuses where deleted_at is null order by position")).map((x) => x.name);
  return [names.includes("OA Stage") && !names.includes("Assessment"), JSON.stringify(names)];
});

// ==== A fresh, non-tech account ===========================================================
await check("a new account starts with neutral statuses and closure reasons", async () => {
  const names = (await as(FRESH, "select name from public.application_statuses where deleted_at is null order by position")).map((x) => x.name);
  const stages = await as(FRESH, "select s.name, public_stage.stage, public_stage.closure_reason from public.application_statuses s, lateral public.status_stage(s.name) public_stage order by s.position");
  const want = ["Applied", "Assessment", "Interview", "Offer", "Rejected", "Withdrawn", "No response", "Accepted"];
  const reasons = Object.fromEntries(stages.map((x) => [x.name, `${x.stage}/${x.closure_reason}`]));
  return [
    JSON.stringify(names) === JSON.stringify(want) && reasons["Withdrawn"] === "closed/withdrawn" && reasons["No response"] === "closed/no_response"
      && reasons["Accepted"] === "closed/accepted" && reasons["Assessment"] === "assessment/null" && !names.some((n) => /\boa\b|leetcode/i.test(n)),
    JSON.stringify(reasons),
  ];
});

await check("a new account saves an opportunity and moves it Applied → Interview → Offer → Accepted, skipping Assessment", async () => {
  const id = (await r(FRESH, "public.add_application_reminder('City Library', 'Librarian', '2026-12-10')")).row.id;
  const app = (await r(FRESH, "public.apply_application_reminder($1, '2026-12-11')", [id])).row;
  const seen = [await opp(FRESH, id)];
  for (const s of ["Interview", "Offer", "Accepted"]) {
    await r(FRESH, "public.update_application($1, 'City Library', 'Librarian', '2026-12-11', $2, null)", [app.id, s]);
    seen.push(await opp(FRESH, id));
  }
  const path = seen.map((o) => `${o.status_label}:${o.stage}`);
  const last = seen.at(-1);
  return [
    JSON.stringify(path) === JSON.stringify(["Applied:applied", "Interview:interview", "Offer:offer", "Accepted:closed"])
      && last.closure_reason === "accepted" && seen.every((o) => o.id === id),
    JSON.stringify(path),
  ];
});

await check("the inbox's 'OA Stage' proposal lands on a new account's Assessment", async () => {
  const name = await r(FRESH, "public.application_status_name('OA Stage')");
  return [name === "Assessment", name];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
