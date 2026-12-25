// Checks scripts/snapshot-counts.mjs's snapshot and compare on a local copy of the schema: no
// staging or production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-snapshot-counts.mjs
//
// Two users' recruiting rows and files from before Phase 9, snapshot, every later migration
// (all of Phase 9, the archived-tabs backfill included), snapshot again: the compare passes. Then
// each kind of loss, made in a transaction that's rolled back, must fail it: a row deleted, a
// row's created_at or file path rewritten, a row soft-deleted, a row moved to another user, a
// file removed, a table dropped. A one-user snapshot leaves the other user out and still finds
// that user's file from before per-user folders. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";
import { compareSnapshots } from "./snapshot/compareSnapshots.mjs";
import { pgliteReader } from "./snapshot/pgliteReader.mjs";
import { takeSnapshot } from "./snapshot/takeSnapshot.mjs";

const FIRST_PHASE_9 = "20261223141700_opportunity_foundation.sql";
const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OTHER = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";

const db = await openLocalDb();
async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const r = async (sub, sql, params) => (await as(sub, `select ${sql} as r`, params))[0].r;

// ---- Before Phase 9 ------------------------------------------------------------------------------
await applyMigrations(db, { to: FIRST_PHASE_9 });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);
for (const u of [ME, OTHER]) await db.query("select public.provision_user($1)", [u]);
const app = (await r(ME, "public.save_application('Acme', 'Nurse', '2026-12-01', 'Applied', null)")).row;
await r(ME, "public.save_application('Globex', 'Teacher', '2026-12-02', 'Applied', null)");
await r(ME, "public.add_application_reminder('Initech', 'Chef', '2026-12-03')");
await r(ME, "public.add_reminder('Call back', '2027-01-10', '2026-12-03')");
const cb = (await r(ME, "public.log_callback('2026-12-04', 'Acme', 'Phone screen', null, null, null)")).row;
await r(ME, "public.add_callback_update($1, 'Went fine', null)", [cb.id]);
await r(ME, "public.log_leetcode('2026-12-04', 'Two Sum', 20, null, null, false, null, null, null, false)");
await r(OTHER, "public.save_application('Umbrella', 'Chef', '2026-12-02', 'Applied', null)");
// A resume PDF from before per-user folders ({application id}/{uuid}.pdf), and one in a user folder.
const oldPath = `${app.id}/11111111-1111-4111-8111-111111111111.pdf`;
await db.query("insert into storage.objects (bucket_id, name) values ('resumes', $1), ('job-attachments', $2), ('job-attachments', $3)",
  [oldPath, `${ME}/${app.id}/22222222-2222-4222-8222-222222222222`, `${OTHER}/x/33333333-3333-4333-8333-333333333333`]);
await db.query("insert into public.application_resumes (user_id, application_id, pdf_path, pdf_name) values ($1, $2, $3, 'r.pdf')", [ME, app.id, oldPath]);
await db.query("insert into public.job_attachments (user_id, application_id, kind, label, file_path, file_name) values ($1, $2, 'file', 'Offer', $3, 'o.pdf')",
  [ME, app.id, `${ME}/${app.id}/22222222-2222-4222-8222-222222222222`]);
// Applications archived, so the backfill in 20261225180100 has a row to update.
await db.query("update public.settings set archived_tabs = array['applications'] where user_id = $1", [OTHER]);

const reader = pgliteReader(db);
const before = await takeSnapshot(reader);

// ---- Phase 9 -------------------------------------------------------------------------------------
await applyMigrations(db, { from: FIRST_PHASE_9 });
const after = await takeSnapshot(reader);

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

/** A snapshot of the database with `sql` applied (then `more`, each [sql, params]), rolled back after. */
async function snapshotWith(sql, params = [], more = []) {
  let snap;
  await db.transaction(async (tx) => {
    for (const [q, p] of [[sql, params], ...more]) await tx.query(q, p);
    snap = await takeSnapshot(pgliteReader(tx));
    await tx.rollback();
  });
  return snap;
}
const failsWith = async (sql, params, words) => {
  const { ok, problems } = compareSnapshots(after, await snapshotWith(sql, params));
  return [!ok && problems.some((p) => p.includes(words)), problems.join(" | ") || "passed"];
};

await check("Phase 9's migrations lose and rewrite nothing", () => {
  const { ok, problems, notes } = compareSnapshots(before, after);
  return [ok && before.tables.contacts.missing && !after.tables.contacts.missing, [...problems, ...notes].join(" | ")];
});
await check("the snapshot counts every seeded row and file", () => [
  before.tables.applications.users[ME].live === 2 && before.tables.applications.users[OTHER].live === 1
    && before.tables.callback_updates.users[ME].live === 1 && before.storage[ME].count === 2 && before.storage[OTHER].count === 1,
  JSON.stringify({ apps: before.tables.applications.users, storage: before.storage }),
]);
await check("a file from before per-user folders belongs to its row's user", () => [
  before.storage[ME].buckets.resumes === 1 && !before.storage["(unattributed)"], JSON.stringify(before.storage),
]);
await check("nothing in clear: no names, bodies or file names in the snapshot", () => {
  const text = JSON.stringify(after);
  return [!["Acme", "Nurse", "Went fine", "Two Sum", "Offer", "r.pdf", oldPath].some((w) => text.includes(w)), "found text"];
});
await check("an unchanged database compares clean", async () => {
  const { ok, problems } = compareSnapshots(after, await takeSnapshot(reader));
  return [ok, problems.join(" | ")];
});

await check("a deleted row fails it", () => failsWith("delete from public.callback_updates where user_id = $1", [ME], "callback_updates, user " + ME + ": 1 row(s) lost"));
await check("a rewritten created_at fails it", () =>
  failsWith("update public.applications set created_at = created_at - interval '1 day' where id = $1", [app.id], "changed reference"));
await check("a rewritten file path fails it", () =>
  failsWith("update public.application_resumes set pdf_path = $1 where user_id = $2", [`${ME}/moved.pdf`, ME], "application_resumes"));
await check("a soft delete since fails it", () =>
  failsWith("update public.applications set deleted_at = now() where id = $1", [app.id], "soft-deleted since"));
await check("a row moved to another user fails it", () =>
  failsWith("update public.leetcode_log set user_id = $1 where user_id = $2", [OTHER, ME], "leetcode_log, user " + ME + ": 1 row(s) lost"));
await check("a removed file fails it", () => failsWith("delete from storage.objects where name = $1", [oldPath], `storage, ${ME}: 1 file(s) gone`));
await check("a dropped table fails it", () => failsWith("drop table public.callback_updates", [], "callback_updates: in the first snapshot, missing"));
await check("an added row passes, as a note", async () => {
  const { ok, notes } = compareSnapshots(after, await snapshotWith(
    "insert into auth.users (id, email) values ('0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d', 'new@example.com')", [],
    [["select public.provision_user('0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d')", []]]));
  const b = await snapshotWith("insert into public.reminders (user_id, body, noted_date) values ($1, 'x', '2026-12-05')", [ME]);
  const c = compareSnapshots(after, b);
  return [ok && c.ok && c.notes.some((n) => n.startsWith(`reminders, user ${ME}: 1 row(s) added`)), [...notes, ...c.notes].join(" | ")];
});
await check("a restore passes", async () => {
  await db.query("update public.reminders set deleted_at = now() where user_id = $1", [ME]);
  const hidden = await takeSnapshot(reader);
  await db.query("update public.reminders set deleted_at = null where user_id = $1", [ME]);
  const { ok, notes } = compareSnapshots(hidden, await takeSnapshot(reader));
  return [ok && notes.some((n) => n.includes("restored")), notes.join(" | ")];
});

await check("one user's snapshot leaves the other out, files included", async () => {
  const mine = await takeSnapshot(reader, { user: ME });
  const users = new Set(Object.values(mine.tables).flatMap((t) => Object.keys(t.users ?? {})));
  return [users.size === 1 && users.has(ME) && Object.keys(mine.storage).join() === ME && mine.storage[ME].count === 2,
    JSON.stringify({ users: [...users], storage: mine.storage })];
});
await check("snapshots of different scopes don't compare", async () => {
  const { ok, problems } = compareSnapshots(after, await takeSnapshot(reader, { user: ME }));
  return [!ok && problems[0].startsWith("Different scopes"), problems.join(" | ")];
});

let failed = 0;
for (const { id, ok, detail } of results) {
  console.log(`${ok ? "ok  " : "FAIL"} ${id}${ok ? "" : `: ${detail}`}`);
  if (!ok) failed += 1;
}
console.log(failed ? `${failed} of ${results.length} failed.` : `All ${results.length} passed.`);
process.exit(failed ? 1 : 0);
