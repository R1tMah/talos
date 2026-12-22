import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "440421a2-aa8b-4990-875e-f1433dd8be01";
const other = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'journal-test@example.com')", [other]);
const as = (sub, sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  return (await tx.query(sql, args)).rows[0].result;
});
const add = (user, kind, body, title, journalId = null) =>
  as(user, "select public.add_journal_entry($1, '2026-12-01', $2, $3, $4) as result", [kind, body, title, journalId]);
const edit = (user, id, body, title) =>
  as(user, "select public.set_journal_entry($1, $2, $3) as result", [id, body, title]);
const undo = (id) => as(owner, "select public.undo_action($1) as result", [id]);
const find = (user, id) => as(user, "select (select to_jsonb(n) from public.notes n where id = $1) as result", [id]);

const journal = await as(owner, "select public.add_journal('Field notes') as result");
const body = "  Cotton\n\nDelivered.  ";
for (const kind of ["personal", "journal", "content", "custom"]) {
  const created = await add(owner, kind, body, "Delivery", kind === "custom" ? journal.row.id : null);
  assert.equal(created.status, "saved", kind);
  assert.equal(created.row.body, body);
  assert.equal(created.row.title, "Delivery");
  assert.equal(created.row.logical_date, "2026-12-01");
  assert.equal(await find(other, created.row.id), null);
  assert.equal((await edit(other, created.row.id, "changed", "")).status, "not_found");
  const edited = await edit(owner, created.row.id, body, "");
  assert.equal(edited.row.title, null);
  assert.equal(edited.row.created_at, created.row.created_at);
  assert.equal(edited.row.journal_id, created.row.journal_id);
  assert.equal((await undo(edited.action_id)).status, "done");
  assert.equal((await find(owner, created.row.id)).title, "Delivery");
  assert.equal((await undo(created.action_id)).status, "done");
  assert.ok((await find(owner, created.row.id)).deleted_at);
}
assert.equal((await add(other, "journal", body, "")).status, "not_found");
assert.equal((await add(other, "content", body, "")).status, "not_found");
assert.equal((await add(other, "custom", body, "", journal.row.id)).status, "not_found");

const previous = await as(owner, "select public.add_note('personal', '2026-12-01', $1) as result", [body]);
assert.equal(previous.row.title, null);
await db.query("update public.actions set after = after - 'title' where id = $1", [previous.action_id]);
const titled = await edit(owner, previous.row.id, body, "Added later");
assert.equal((await undo(previous.action_id)).status, "conflict");
assert.equal((await undo(titled.action_id)).status, "done");
assert.equal((await undo(previous.action_id)).status, "done");

await db.close();
console.log("Journal titles, row preservation, isolation, and legacy Undo passed.");
