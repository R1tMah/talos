import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "440421a2-aa8b-4990-875e-f1433dd8be01";
const other = "1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b";
const entryId = "21110000-0000-0000-0000-000000000000";
await db.query("insert into auth.users (id, email) values ($1, 'filing@example.com')", [other]);

async function as(user, sql, args = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
    return (await tx.query(sql, args)).rows[0]?.result;
  });
}

const body = "  **Original**\n\nText  ";
const capture = (user, kind) => as(user,
  "select public.capture_journal_entry($1, $2, '2026-12-01', $3, 'Title', null, 'markdown') as result",
  [entryId, kind, body]);
assert.equal((await capture(other, "journal")).status, "not_found");
const created = (await capture(owner, "uncategorized")).row;
assert.equal(created.kind, "uncategorized");
assert.equal((await capture(owner, "uncategorized")).action_id, null);
assert.equal(await as(other, "select to_jsonb(notes) as result from public.notes where id = $1", [entryId]), undefined);

const source = (await as(owner, "select public.add_journal('Field notes') as result")).row;
const target = (await as(owner, "select public.add_journal('Second category') as result")).row;
const metadata = await as(owner,
  "select public.update_journal_category($1, 'star', false, $2) as result", [source.id, target.id]);
assert.equal(metadata.row.position, target.position);
assert.equal(metadata.row.icon, "star");
assert.equal(metadata.row.dashboard_pinned, false);

const undo = (result) => as(owner, "select public.undo_actions($1, $2) as result", [result.action_ids, result.action_id]);
assert.equal((await undo(metadata)).status, "done");
const positioned = await as(owner, "select to_jsonb(journals) as result from public.journals where id = $1", [source.id]);
assert.equal(positioned.position, source.position);
assert.equal(positioned.icon, null);

const save = (user, kind, category) => as(user,
  "select public.update_journal_entry($1, $2, 'Title', '2026-12-01', $3, $4, 'markdown') as result",
  [entryId, body, kind, category]);
assert.equal((await save(other, "custom", source.id)).status, "not_found");
assert.equal((await save(owner, "custom", source.id)).row.id, entryId);
const photo = `${owner}/${entryId}/00000000-0000-0000-0000-000000000000`;
assert.equal(await as(owner, "select public.can_access_journal_photo($1) as result", [photo]), true);
assert.equal(await as(other, "select public.can_access_journal_photo($1) as result", [photo]), false);

const remove = (user, kind, category = null) => as(user,
  "select public.refile_deleted_journal($1, $2, $3) as result", [source.id, kind, category]);
assert.equal((await remove(other, "uncategorized")).status, "not_found");
assert.equal((await remove(owner, "custom", source.id)).status, "invalid");
const deletion = await remove(owner, "custom", target.id);
assert.equal(deletion.status, "saved");
const row = () => as(owner, "select to_jsonb(notes) as result from public.notes where id = $1", [entryId]);
assert.equal((await row()).journal_id, target.id);
const changed = await as(owner,
  "select public.update_journal_entry($1, 'Later edit', 'Title', '2026-12-01', 'custom', $2, 'markdown') as result",
  [entryId, target.id]);
assert.equal(changed.status, "saved");
assert.equal((await undo(deletion)).status, "conflict");
assert.equal((await row()).body, "Later edit");
assert.ok(await as(owner, "select deleted_at as result from public.journals where id = $1", [source.id]));
assert.equal((await as(owner, "select public.undo_action($1) as result", [changed.action_id])).status, "done");
const undone = await undo(deletion);
assert.equal(undone.status, "done");
const laterEntry = await as(owner, "select public.add_note('custom', '2026-12-08', 'Added after Undo', 'manual', $1) as result", [source.id]);
assert.equal(laterEntry.status, "saved");
const redoIds = [...undone.redo_ids].reverse();
assert.equal((await as(owner, "select public.undo_actions($1, $2) as result", [redoIds, redoIds.at(-1)])).status, "conflict");
assert.equal((await row()).journal_id, source.id);
assert.equal((await as(owner, "select public.undo_action($1) as result", [laterEntry.action_id])).status, "done");
assert.equal((await row()).journal_id, source.id);
assert.equal((await remove(owner, "uncategorized")).status, "saved");
const refiled = await row();
assert.deepEqual(refiled, created);
assert.equal(await as(owner, "select public.can_access_journal_photo($1) as result", [photo]), true);
assert.equal((await save(owner, "custom", source.id)).status, "not_found");

const archives = await as(other, "select public.import_journal_entries('uncategorized', null, $1) as result",
  [JSON.stringify([{ date: "2026-12-01", title: "Archive", body, created_at: "2026-12-01T13:20:00Z" }])]);
assert.equal(archives.inserted, 1);

const season = (await as(other, "select public.add_season('Filing season', '', null, null) as result")).row.id;
const pick = (user) => as(user, "select public.set_season_journal($1, 'uncategorized', null, true) as result", [season]);
assert.equal((await pick(other)).row.kind, "uncategorized");
assert.equal((await pick(owner)).status, "not_found");

const legacy = await as(owner, "select public.add_journal('Legacy category') as result");
await as(owner,
  "update public.actions set after = after - 'icon' - 'dashboard_pinned' where id = $1 returning id as result",
  [legacy.action_id]);
assert.equal((await as(owner, "select public.undo_action($1) as result", [legacy.action_id])).status, "done");

await db.close();
console.log("Journal filing, refile and undo, category presentation, photos, and archive import passed.");
