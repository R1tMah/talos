import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "440421a2-aa8b-4990-875e-f1433dd8be01";
const other = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'capture-test@example.com')", [other]);

async function as(user, sql, args = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
    return (await tx.query(sql, args)).rows[0]?.result;
  });
}

const body = "  # Title\n\n- **One**\n- *Two*  ";
const entryId = "11110000-0000-0000-0000-000000000000";
const capture = () => as(owner,
  "select public.capture_journal_entry($1, 'personal', '2026-12-01', $2, 'Title', null, 'markdown') as result", [entryId, body]);
const created = await capture();
assert.equal(created.status, "saved");
assert.equal(created.row.body, body);
assert.equal(created.row.body_format, "markdown");
const { row, action_id: createAction } = created;
assert.equal((await capture()).action_id, null);

const custom = await as(owner, "select public.add_journal('Field notes') as result");
const update = (user, kind, journalId) => as(user,
  "select public.update_journal_entry($1, $2, 'Title', '2026-12-05', $3, $4, 'markdown') as result",
  [row.id, body, kind, journalId]);

assert.equal((await update(other, "personal", null)).status, "not_found");
assert.equal((await update(owner, "custom", "00000000-0000-0000-0000-000000000000")).status, "not_found");
const moved = await update(owner, "custom", custom.row.id);
assert.equal(moved.row.id, row.id);
assert.equal(moved.row.created_at, row.created_at);
assert.equal(moved.row.logical_date, "2026-12-05");
assert.equal(moved.row.journal_id, custom.row.id);
assert.equal(moved.row.body, body);

const path = `${owner}/${row.id}/00000000-0000-0000-0000-000000000000`;
const ownObject = `insert into storage.objects (bucket_id, name) values ('journal-photos', $1) returning name as result`;
assert.equal(await as(owner, ownObject, [path]), path);
assert.equal(await as(other, "select count(*)::int as result from storage.objects where name = $1", [path]), 0);
await assert.rejects(as(other, ownObject, [path]), { code: "42501" });
await assert.rejects(as(other, ownObject, [path.replace(owner, other)]), { code: "42501" });
assert.equal(await as(other, "delete from storage.objects where name = $1 returning name as result", [path]), undefined);
assert.equal(await as(owner, "delete from storage.objects where name = $1 returning name as result", [path]), path);
await as(owner, ownObject, [path]);

const undo = (id) => as(owner, "select public.undo_action($1) as result", [id]);
assert.equal((await undo(moved.action_id)).status, "done");
const restored = await as(owner, "select to_jsonb(notes) as result from public.notes where id = $1", [row.id]);
assert.equal(restored.logical_date, row.logical_date);
assert.equal(restored.kind, "personal");
assert.equal(restored.body_format, "markdown");
assert.equal((await undo(createAction)).status, "done");
assert.equal(await as(owner, "select count(*)::int as result from storage.objects where name = $1", [path]), 0);

const old = await as(owner, "select public.add_note('personal', '2026-12-01', 'Legacy') as result");
await db.query("update public.actions set after = after - 'body_format' where id = $1", [old.action_id]);
assert.equal((await undo(old.action_id)).status, "done");

await db.close();
console.log("Journal formatting round trips, date and move undo, and photo policies passed.");
