import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "440421a2-aa8b-4990-875e-f1433dd8be01";
const other = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'season-journals@example.com')", [other]);
const as = (sub, sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  return (await tx.query(sql, args)).rows[0]?.result;
});
const pick = (user, season, kind, journal, on) =>
  as(user, "select public.set_season_journal($1, $2, $3, $4) as result", [season, kind, journal, on]);
const undo = (user, id) => as(user, "select public.undo_action($1) as result", [id]);
const live = (user, season) =>
  as(user, "select coalesce(jsonb_agg(kind order by kind), '[]') as result from public.season_journals where season_id = $1 and deleted_at is null", [season]);

const season = (await as(owner, "select public.add_season('Fall', '', '2026-09-01', '2026-12-15') as result")).row.id;
const theirs = (await as(other, "select public.add_season('Theirs', '', null, null) as result")).row.id;
const journal = (await as(owner, "select public.add_journal('Dreams') as result")).row.id;
const theirJournal = (await as(other, "select public.add_journal('Gratitude') as result")).row.id;

// Picking, re-picking (no new action) and the shape checks.
const p1 = await pick(owner, season, "personal", null, true);
assert.equal(p1.status, "saved");
assert.ok(p1.action_id);
assert.equal((await pick(owner, season, "personal", null, true)).action_id, null);
assert.equal((await pick(owner, season, "custom", journal, true)).status, "saved");
assert.equal((await pick(owner, season, "journal", null, true)).status, "saved");
assert.deepEqual(await live(owner, season), ["custom", "journal", "personal"]);
assert.equal((await pick(owner, season, "custom", null, true)).status, "invalid");
assert.equal((await pick(owner, season, "personal", journal, true)).status, "invalid");
assert.equal((await pick(owner, season, "weight", null, true)).status, "invalid");

// Work and Content are the owner's only; another user can't pick them, even for their own season.
assert.equal((await pick(other, theirs, "journal", null, true)).status, "not_found");
assert.equal((await pick(other, theirs, "content", null, true)).status, "not_found");
assert.equal((await pick(other, theirs, "personal", null, true)).status, "saved");

// RLS: neither user sees, nor writes to, the other's seasons, journals or picks.
assert.deepEqual(await live(other, season), []);
assert.deepEqual(await live(owner, theirs), []);
assert.equal((await pick(other, season, "personal", null, false)).status, "not_found");
assert.equal((await pick(owner, theirs, "personal", null, true)).status, "not_found");
assert.equal((await pick(other, theirs, "custom", journal, true)).status, "not_found");
assert.equal((await pick(owner, season, "custom", theirJournal, true)).status, "not_found");
await assert.rejects(as(other, "insert into public.season_journals (user_id, season_id, kind) values ($1, $2, 'personal') returning id as result", [owner, season]));

// Unpick, Undo (brings it back), Undo the undo (unpicked again), pick again: one row throughout.
const off = await pick(owner, season, "personal", null, false);
assert.ok(off.row.deleted_at);
assert.deepEqual(await live(owner, season), ["custom", "journal"]);
const undone = await undo(owner, off.action_id);
assert.equal(undone.status, "done");
assert.deepEqual(await live(owner, season), ["custom", "journal", "personal"]);
assert.equal((await undo(owner, undone.redo_id)).status, "done");
assert.deepEqual(await live(owner, season), ["custom", "journal"]);
assert.equal((await pick(owner, season, "personal", null, true)).row.id, p1.row.id);
assert.equal(await as(owner, "select count(*)::int as result from public.season_journals where season_id = $1 and kind = 'personal'", [season]), 1);

// Undo of the first pick soft-deletes it.
const p2 = await pick(owner, season, "content", null, true);
assert.equal((await undo(owner, p2.action_id)).status, "done");
assert.deepEqual(await live(owner, season), ["custom", "journal", "personal"]);

// Unpicking something never picked writes nothing.
const noop = await pick(owner, season, "content", null, false);
assert.equal(noop.status, "saved");
assert.equal(noop.action_id, null);
assert.equal((await pick(owner, season, "custom", theirJournal, false)).status, "not_found");

await db.close();
console.log("Season journal picks: owner-only kinds, RLS isolation, one row per pick, and Undo passed.");
