import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const a = "00000000-0000-4000-8000-0000000000aa";
const b = "00000000-0000-4000-8000-0000000000bb";
await db.query("insert into auth.users (id,email) values ($1,'a@example.com'), ($2,'b@example.com')", [a, b]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}

const g1 = "11111111-1111-4111-8111-111111111111";
const g2 = "22222222-2222-4222-8222-222222222222";
const save = "select public.save_tracker_group($1, $2, 'chart', $3, $4, $5) as id";
const groups = "select id, name, member_ids, rows, deleted_at is not null as gone from public.tracker_groups order by name";
const order = "select card_ids from public.dashboard_order";

await as(a, save, [g1, "Body", ["weight", "runs"], "{}", [`group:${g1}`, "chess"]]);
assert.deepEqual(await as(a, order), [{ card_ids: [`group:${g1}`, "chess"] }]);
assert.deepEqual(await as(b, groups), []);
assert.deepEqual(await as(b, "update public.tracker_groups set name = 'x' returning id"), []);
assert.deepEqual(await as(b, order), []);
await assert.rejects(as(b, "insert into public.tracker_groups (id,user_id,name,member_ids) values ($1,$2,'x','{weight}')", [g2, a]), /permission denied/);
await assert.rejects(as(b, "update public.tracker_groups set user_id = $1", [b]), /permission denied/);

// Another user can use the same cards: a card is in at most one group per user.
await as(b, save, [g2, "Mine", ["weight"], "{}", [`group:${g2}`]]);
assert.equal((await as(a, groups)).length, 1);
await assert.rejects(as(a, save, ["33333333-3333-4333-8333-333333333333", "Dup", ["runs"], "{}", []]), /already in another group/);
await assert.rejects(as(a, save, ["33333333-3333-4333-8333-333333333333", "Nest", [`group:${g2}`], "{}", []]), /another group/);
await assert.rejects(as(a, save, ["33333333-3333-4333-8333-333333333333", "Empty", [], "{}", []]));

// Editing keeps the id; moving a member out frees the card.
await as(a, save, [g1, "Body 2", ["weight", "runs", "nutrition"], JSON.stringify({ weight: ["lifts"] }), [`group:${g1}`]]);
assert.deepEqual(await as(a, groups), [{ id: g1, name: "Body 2", member_ids: ["weight", "runs", "nutrition"], rows: { weight: ["lifts"] }, gone: false }]);

// Ungroup: the soft delete and the order change together, and a failure rolls both back.
await assert.rejects(as(a, "select public.ungroup_tracker_group($1, '{x}')", [g2]), /no such group/);
assert.deepEqual(await as(a, order), [{ card_ids: [`group:${g1}`] }]);
await as(a, "select public.ungroup_tracker_group($1, $2)", [g1, ["weight", "runs", "nutrition"]]);
assert.deepEqual(await as(a, order), [{ card_ids: ["weight", "runs", "nutrition"] }]);
assert.equal((await as(a, groups))[0].gone, true);
assert.deepEqual(await as(b, order), [{ card_ids: [`group:${g2}`] }]);
// The ungrouped cards can be grouped again.
await as(a, save, [g2.replace(/2/g, "4"), "Again", ["weight"], "{}", []]);

await assert.rejects(as(a, "delete from public.tracker_groups"), /permission denied/);
await db.close();
console.log("tracker groups ok");
