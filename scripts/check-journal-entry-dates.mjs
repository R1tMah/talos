import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "440421a2-aa8b-4990-875e-f1433dd8be01";
const other = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'journal-dates@example.com')", [other]);
const as = (sub, sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  return (await tx.query(sql, args)).rows[0].result;
});
const add = (user, kind, journalId = null) =>
  as(user, "select public.add_journal_entry($1, '2026-12-10', 'Body', 'Title', $2) as result", [kind, journalId]);
const edit = (user, id, body, title, date) =>
  as(user, "select public.set_journal_entry($1, $2, $3, $4::date) as result", [id, body, title, date]);
const undo = (id) => as(owner, "select public.undo_action($1) as result", [id]);
const find = (id) => as(owner, "select (select to_jsonb(n) from public.notes n where id = $1) as result", [id]);
const actionCount = () => as(owner, "select count(*)::int as result from public.actions");

const journal = await as(owner, "select public.add_journal('Dated') as result");
for (const kind of ["personal", "journal", "content", "custom"]) {
  const created = await add(owner, kind, kind === "custom" ? journal.row.id : null);
  assert.equal(created.status, "saved", kind);
  const id = created.row.id;

  const before = await actionCount();
  const same = await edit(owner, id, "Body", "Title", "2026-12-10");
  assert.equal(same.status, "saved");
  assert.equal(same.action_id, null);
  assert.equal(await actionCount(), before, `${kind}: nothing changed, nothing logged`);

  const moved = await edit(owner, id, "Body", "Title", "2026-12-03");
  assert.ok(moved.action_id, `${kind}: a date-only change is logged`);
  assert.equal(moved.row.logical_date, "2026-12-03");
  assert.equal(await actionCount(), before + 1);
  assert.equal((await undo(moved.action_id)).status, "done");
  assert.equal((await find(id)).logical_date, "2026-12-10", `${kind}: Undo restores the date`);

  const all = await edit(owner, id, "New body", "  New title ", "2026-11-30");
  const action = await as(owner, "select to_jsonb(a) as result from public.actions a where id = $1", [all.action_id]);
  assert.equal(action.before.logical_date, "2026-12-10");
  assert.equal(action.before.body, "Body");
  assert.equal(action.after.logical_date, "2026-11-30");
  assert.equal(action.after.body, "New body");
  assert.equal(action.after.title, "New title");
  assert.equal(all.row.created_at, created.row.created_at);
  assert.equal(all.row.journal_id, created.row.journal_id);
  assert.equal((await undo(all.action_id)).status, "done");
  const restored = await find(id);
  assert.deepEqual([restored.logical_date, restored.body, restored.title], ["2026-12-10", "Body", "Title"]);

  assert.equal((await edit(other, id, "Body", "Title", "2026-12-01")).status, "not_found", `${kind}: another user's row`);
  assert.equal((await find(id)).logical_date, "2026-12-10");

  const three = await as(owner, "select public.set_journal_entry($1, 'Three', 'Args') as result", [id]);
  assert.equal(three.status, "saved");
  assert.equal(three.row.body, "Three");
  assert.equal(three.row.logical_date, "2026-12-10", `${kind}: the three-argument version keeps the date`);
}

// A non-owner's own journal/content rows (inserted directly: add_journal_entry refuses them) stay not_found.
for (const kind of ["journal", "content"]) {
  const { rows } = await db.query(
    "insert into public.notes (user_id, kind, logical_date, body) values ($1, $2, '2026-12-10', 'x') returning id",
    [other, kind],
  );
  assert.equal((await edit(other, rows[0].id, "y", "", "2026-12-01")).status, "not_found", kind);
}
const mine = await add(other, "personal");
assert.equal((await edit(other, mine.row.id, "Body", "Title", "2026-12-01")).row.logical_date, "2026-12-01");

await db.close();
console.log("Journal entry dates: one action, no-op, isolation, owner gate, Undo, and the three-argument version passed.");
