// Checks the status editor's stage picker (Settings > Applications > Statuses and stages) on a
// local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-status-stage-picker.mjs
//
// Makes the same calls the editor makes (lib/recruiting/setStatusStage.ts, the list writes in
// lib/ownerListApi.ts, the toast's Undo in lib/undo.ts), as a user under RLS: a custom status
// gets a stage, changes stage, and the change is undone; renaming, reordering and removing a
// status keep its stage; closure reasons only go with closed; a starting status's stage can be
// changed and its key's default comes back on Undo; and the stage read the editor uses
// (application_status_stages) shows only the user's own. Cross-user writes are covered in
// check-opportunity-foundation.mjs. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const ME = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const OTHER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";

const db = await openLocalDb();
await applyMigrations(db);
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, `select ${sql} as r`, params)).r;
// What the editor shows for a status: status_stage() by its live name, as the adapter computes it.
const stageOf = async (name) => one(ME, "select stage, closure_reason from public.status_stage($1)", [name]);
const shown = async (name) => {
  const s = await stageOf(name);
  return s.stage ? `${s.stage}/${s.closure_reason ?? "-"}` : "none";
};
const pick = (id, stage, reason = null) =>
  reason ? r(ME, "public.set_application_status_stage($1, $2, $3)", [id, stage, reason]) : r(ME, "public.set_application_status_stage($1, $2)", [id, stage]);
const undo = (actionId) => r(ME, "public.undo_action($1)", [actionId]);

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

const added = await r(ME, "public.add_application_status('Phone screen')");
const phone = added.row.id;
const app = (await r(ME, "public.save_application('Acme', 'Analyst', '2026-12-01', 'Phone screen', null)")).row;
const opp = async () => one(ME, "select status_label, stage, closure_reason from public.opportunities_v1 where application_id = $1", [app.id]);

await check("a new custom status has no stage until the user picks one", async () => {
  const o = await opp();
  return [(await shown("Phone screen")) === "none" && o.stage === null, JSON.stringify(o)];
});

let firstPick;
await check("picking Interview gives it, and its applications, the interview stage", async () => {
  firstPick = await pick(phone, "interview");
  const o = await opp();
  return [firstPick.status === "saved" && firstPick.action_id && o.stage === "interview", JSON.stringify({ firstPick, o })];
});

let secondPick;
await check("changing it to Closed — no response sets the reason too", async () => {
  secondPick = await pick(phone, "closed", "no_response");
  return [secondPick.status === "saved" && (await shown("Phone screen")) === "closed/no_response", JSON.stringify(secondPick)];
});

await check("picking the stage it already has logs nothing (no toast)", async () => {
  const same = await pick(phone, "closed", "no_response");
  return [same.status === "saved" && same.action_id === null, JSON.stringify(same)];
});

await check("Undo of the change puts back Interview; Undo of the first pick puts back no stage", async () => {
  const u1 = await undo(secondPick.action_id);
  const after1 = await shown("Phone screen");
  const u2 = await undo(firstPick.action_id);
  const after2 = await shown("Phone screen");
  return [u1.status === "done" && after1 === "interview/-" && u2.status === "done" && after2 === "none", JSON.stringify({ u1, after1, u2, after2 })];
});

await check("picking again after Undo works, on the same row", async () => {
  const again = await pick(phone, "interview");
  const n = (await one(ME, "select count(*)::int as n from public.application_status_stages where status_id = $1", [phone])).n;
  return [again.status === "saved" && (await shown("Phone screen")) === "interview/-" && n === 1, JSON.stringify({ again, n })];
});

let ren;
await check("renaming the status keeps its stage and moves its applications along", async () => {
  ren = await r(ME, "public.rename_application_status($1, 'Recruiter call')", [phone]);
  const o = await opp();
  return [ren.status === "saved" && o.status_label === "Recruiter call" && o.stage === "interview" && (await shown("Recruiter call")) === "interview/-",
    JSON.stringify({ ren: ren.status, o })];
});

await check("Undo of the rename keeps the stage under the old name", async () => {
  // As the toast's Undo does it (lib/undo.ts announceWrite): every action of the write, newest first.
  const all = [ren.action_id, ...(ren.action_ids ?? []).filter((id) => id !== ren.action_id).reverse()];
  const u = await r(ME, "public.undo_actions($1::uuid[], $2::uuid)", [all, ren.action_id]);
  const o = await opp();
  return [u.status === "done" && o.status_label === "Phone screen" && o.stage === "interview", JSON.stringify({ u, o })];
});

await check("reordering the status keeps its stage", async () => {
  const mv = await r(ME, "public.move_application_status($1, -1)", [phone]);
  return [mv.status === "saved" && (await shown("Phone screen")) === "interview/-", JSON.stringify(mv)];
});

await check("removing the status keeps its stage for the applications still on it", async () => {
  const rm = await r(ME, "public.remove_application_status($1)", [phone]);
  const o = await opp();
  const u = await undo(rm.action_id);
  return [rm.status === "saved" && o.stage === "interview" && u.status === "done", JSON.stringify({ rm: rm.status, o, u })];
});

await check("Applied still can't be removed", async () => {
  const applied = (await one(ME, "select id from public.application_statuses where key = 'applied'")).id;
  const rm = await r(ME, "public.remove_application_status($1)", [applied]);
  return [rm.status === "protected", JSON.stringify(rm)];
});

await check("a starting status's stage can be changed, and Undo brings its key's stage back", async () => {
  const rejected = (await one(ME, "select id from public.application_statuses where key = 'rejected'")).id;
  const before = await shown("Rejected");
  const p = await pick(rejected, "closed", "withdrawn");
  const changed = await shown("Rejected");
  const u = await undo(p.action_id);
  const back = await shown("Rejected");
  return [before === "closed/rejected" && changed === "closed/withdrawn" && u.status === "done" && back === "closed/rejected",
    JSON.stringify({ before, changed, u, back })];
});

await check("Closed — other is closed with no reason", async () => {
  const id = (await r(ME, "public.add_application_status('Done')")).row.id;
  const p = await pick(id, "closed");
  return [p.status === "saved" && (await shown("Done")) === "closed/-", JSON.stringify(p)];
});

await check("a closure reason without closed, or 'saved', is refused and changes nothing", async () => {
  const bad1 = await pick(phone, "offer", "accepted");
  const bad2 = await pick(phone, "saved");
  return [bad1.status === "invalid" && bad2.status === "invalid" && (await shown("Phone screen")) === "interview/-", JSON.stringify({ bad1, bad2 })];
});

await check("the editor's read shows only the user's own stage choices", async () => {
  // Each account starts with its own (Withdrawn, No response, Accepted); none may be another's.
  const mine = (await as(ME, "select status_id from public.application_status_stages")).map((x) => x.status_id);
  const theirs = (await as(OTHER, "select c.status_id, s.id is not null as own from public.application_status_stages c left join public.application_statuses s on s.id = c.status_id"));
  return [mine.includes(phone) && theirs.length > 0 && theirs.every((x) => x.own && !mine.includes(x.status_id)), JSON.stringify({ mine, theirs })];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
