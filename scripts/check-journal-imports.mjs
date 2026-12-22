import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "440421a2-aa8b-4990-875e-f1433dd8be01";
const other = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'journal-imports@example.com')", [other]);
const as = (sub, sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  return (await tx.query(sql, args)).rows[0]?.result;
});
const importAs = (user, kind, journal, entries) =>
  as(user, "select public.import_journal_entries($1, $2, $3) as result", [kind, journal, JSON.stringify(entries)]);
const entries = (user, kind, journal = null) => as(user,
  `select coalesce(jsonb_agg(jsonb_build_object('date', logical_date, 'title', title, 'body', body, 'created_at', created_at) order by logical_date, created_at), '[]') as result
   from public.notes where deleted_at is null and kind = $1 and journal_id is not distinct from $2`, [kind, journal]);

const dreams = (await as(owner, "select public.add_journal('Dreams') as result")).row.id;
const archive = [
  { date: "2025-03-04", title: "Flying", body: "  I was flying.\n\n\tOver the sea.  \n", created_at: "2025-03-04T21:15:00-05:00" },
  { date: "2025-03-05", title: null, body: "No title, no time.", created_at: null },
  { date: "2025-03-05", title: null, body: "No title, no time.", created_at: null },
];

// Saved exactly: body byte for byte, the date, and the source timestamp.
const first = await importAs(owner, "custom", dreams, archive);
assert.equal(first.status, "saved");
assert.equal(first.inserted, 2);
assert.equal(first.skipped, 1);
assert.equal(first.action_ids.length, 2);
const saved = await entries(owner, "custom", dreams);
assert.equal(saved.length, 2);
assert.equal(saved[0].body, archive[0].body);
assert.equal(saved[0].title, "Flying");
assert.equal(saved[0].date, "2025-03-04");
assert.equal(new Date(saved[0].created_at).toISOString(), "2025-03-05T02:15:00.000Z");
assert.equal(saved[1].title, null);

// Re-importing the same file adds nothing, and an entry typed by hand counts as already there.
const again = await importAs(owner, "custom", dreams, archive);
assert.deepEqual([again.inserted, again.skipped, again.action_ids], [0, 3, []]);
await as(owner, "select public.add_journal_entry('personal', '2025-01-01', 'Typed', '') as result");
assert.equal((await importAs(owner, "personal", null, [{ date: "2025-01-01", title: "", body: "Typed" }])).inserted, 0);
// Same text in another journal, or on another day, is not a duplicate.
assert.equal((await importAs(owner, "personal", null, [archive[0]])).inserted, 1);
assert.equal((await importAs(owner, "custom", dreams, [{ ...archive[0], date: "2025-03-06" }])).inserted, 1);

// Owner-only journals, other users' journals, and bad input.
assert.equal((await importAs(other, "journal", null, archive)).status, "not_found");
assert.equal((await importAs(other, "content", null, archive)).status, "not_found");
assert.equal((await importAs(other, "custom", dreams, archive)).status, "not_found");
assert.equal((await importAs(owner, "journal", null, [archive[0]])).inserted, 1);
assert.equal((await importAs(owner, "custom", null, archive)).status, "invalid");
assert.equal((await importAs(owner, "weight", null, archive)).status, "invalid");
assert.equal((await importAs(owner, "personal", null, [])).status, "invalid");
assert.equal((await importAs(owner, "personal", null, [{ date: "2025-01-02" }])).status, "invalid");

// RLS: the other user sees none of it, and importing the same file for them is fresh.
assert.deepEqual(await entries(other, "custom", dreams), []);
assert.equal((await importAs(other, "personal", null, [archive[0]])).inserted, 1);
assert.equal((await entries(owner, "personal")).length, 2);

// Undo reverts the whole import at once, and Redo brings it all back.
const unit = await importAs(owner, "custom", dreams, [{ date: "2025-04-01", title: "A", body: "a" }, { date: "2025-04-02", title: "B", body: "b" }]);
const ids = [...unit.action_ids].reverse();
const undone = await as(owner, "select public.undo_actions($1::uuid[], $2) as result", [ids, ids[0]]);
assert.equal(undone.status, "done");
assert.equal((await entries(owner, "custom", dreams)).length, 3);
const redo = undone.redo_ids;
assert.equal((await as(owner, "select public.undo_actions($1::uuid[], $2) as result", [[...redo].reverse(), redo.at(-1)])).status, "done");
assert.equal((await entries(owner, "custom", dreams)).length, 5);

// An entry edited since the import blocks the undo, and nothing is undone.
const edited = await importAs(owner, "personal", null, [{ date: "2025-05-01", title: "", body: "one" }, { date: "2025-05-02", title: "", body: "two" }]);
const row = (await db.query("select row_id from public.actions where id = $1", [edited.action_ids[1]])).rows[0].row_id;
await as(owner, "select public.set_journal_entry($1, 'changed', '') as result", [row]);
const blocked = await as(owner, "select public.undo_actions($1::uuid[], $2) as result", [[...edited.action_ids].reverse(), edited.action_ids[1]]);
assert.equal(blocked.status, "conflict");
assert.equal((await entries(owner, "personal")).length, 4);

// After an undo, importing the same file again brings the entries back.
const once = await importAs(owner, "custom", dreams, [{ date: "2025-06-01", title: null, body: "x" }]);
await as(owner, "select public.undo_actions($1::uuid[], $2) as result", [once.action_ids, once.action_ids[0]]);
assert.equal((await importAs(owner, "custom", dreams, [{ date: "2025-06-01", title: null, body: "x" }])).inserted, 1);

await db.close();
console.log("Journal imports: verbatim text and timestamps, dedupe, owner-only, RLS, and whole-import Undo passed.");
