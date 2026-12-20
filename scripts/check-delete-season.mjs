import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const other = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')", [owner, other]);

const as = (sub, sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  return (await tx.query(sql, args)).rows[0].result;
});
const season = await as(owner, "select public.add_season('Winter', '', null, null) as result");
const id = season.row.id;
await as(owner, "select public.add_season_note($1, current_date, null, 'A note') as result", [id]);
const remove = (user) => as(user, "select public.delete_season($1) as result", [id]);
const active = (table) => as(owner, `select count(*)::int as result from public.${table} where deleted_at is null`);

assert.equal(await as(owner, "select has_function_privilege('anon', 'public.delete_season(uuid,text)', 'execute') as result"), false);
assert.equal((await remove(other)).status, "not_found");
assert.equal(await active("seasons"), 1);
const deleted = await remove(owner);
assert.equal(deleted.status, "saved");
assert.ok(deleted.row.deleted_at);
assert.ok(deleted.action_id);
assert.equal(await active("seasons"), 0);
assert.equal((await remove(owner)).status, "not_found");
assert.equal((await as(owner, "select public.undo_action($1) as result", [deleted.action_id])).status, "done");
assert.equal(await active("seasons"), 1);
assert.equal(await active("season_notes"), 1);
await db.close();
console.log("Season deletion, user isolation, repeat deletion and Undo passed.");
