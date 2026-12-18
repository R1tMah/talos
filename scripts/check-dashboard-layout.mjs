// save_dashboard_layout (20261217130000): one edit session saved in one transaction.
import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const a = "00000000-0000-4000-8000-0000000000aa";
const b = "00000000-0000-4000-8000-0000000000bb";
await db.query("insert into auth.users (id,email) values ($1,'a@example.com'), ($2,'b@example.com')", [a, b]);
for (const u of [a, b]) await db.query("select public.provision_user($1)", [u]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const H = "33333333-3333-4333-8333-333333333333";
const M = "44444444-4444-4444-8444-444444444444";
const group = (id, name, members, rows = {}) => ({ id, name, icon: "grid", member_ids: members, rows });
const save = (card_ids, groups, removed = [], homeCards = null, archive = [], unarchive = []) =>
  ["select public.save_dashboard_layout($1, $2, $3, $4, $5, $6)", [card_ids, JSON.stringify(groups), removed, homeCards && JSON.stringify(homeCards), archive, unarchive]];
const groups = "select id, name, member_ids, rows, deleted_at is not null as gone from public.tracker_groups order by name";
const live = "select name, member_ids from public.tracker_groups where deleted_at is null order by name";
const order = "select card_ids from public.dashboard_order";
const cards = "select rows from public.home_cards";
const archived = "select archived_tabs from public.settings";

await as(a, "select public.save_weight('2026-12-01', 180.5)");
await as(a, "select public.log_food('2026-12-01', 'Oats', 300, 10)");
const trackerRows = async () => ({
  weights: await as(a, "select * from public.weights order by id"),
  food: await as(a, "select * from public.food_log order by id"),
  actions: await as(a, "select * from public.actions where table_name in ('weights', 'food_log') order by id"),
});
const beforeLayoutEdits = await trackerRows();
assert.equal(beforeLayoutEdits.weights.length, 1);
assert.equal(beforeLayoutEdits.food.length, 1);

// Weight and Lifts in A, Runs and Nutrition in B.
await as(a, ...save([`group:${A}`, `group:${B}`, "chess"], [group(A, "Body", ["weight", "lifts"]), group(B, "Food", ["runs", "nutrition"], { runs: ["count"] })]));
assert.deepEqual(await as(a, live), [{ name: "Body", member_ids: ["weight", "lifts"] }, { name: "Food", member_ids: ["runs", "nutrition"] }]);

// RLS: b sees none of it, and its own save can't touch a's groups.
assert.deepEqual(await as(b, groups), []);
assert.deepEqual(await as(b, order), []);
await as(b, ...save(["weight"], [], [A]));
assert.equal((await as(a, live)).length, 2);
await assert.rejects(as(b, ...save([], [group(A, "Stolen", ["weight"])])), /duplicate key|violates/);
assert.deepEqual((await as(a, live)).map((g) => g.name), ["Body", "Food"]);
// b can group the same cards: one group per card is per user.
await as(b, ...save([`group:${M}`], [group(M, "Mine", ["weight", "nutrition"])]));
assert.deepEqual(await as(b, live), [{ name: "Mine", member_ids: ["weight", "nutrition"] }]);
assert.deepEqual(await as(b, order), [{ card_ids: [`group:${M}`] }]);

// Atomic: a bad group (nested, or a card in two groups) saves nothing at all.
const before = { groups: await as(a, groups), order: await as(a, order), cards: await as(a, cards), archived: await as(a, archived) };
const after = async () => ({ groups: await as(a, groups), order: await as(a, order), cards: await as(a, cards), archived: await as(a, archived) });
await assert.rejects(as(a, ...save(["x"], [group(H, "Nest", [`group:${A}`, "runs"])], [B], { weight: ["thisWeek"] }, ["chess"])), /cannot contain another group/);
assert.deepEqual(await after(), before);
await assert.rejects(as(a, ...save(["x"], [group(H, "Dup", ["weight", "applications"])], [], { weight: ["thisWeek"] }, ["runs"])), /more than one group/);
assert.deepEqual(await after(), before);
await assert.rejects(as(a, ...save(["x"], [group(H, "", ["applications"])])));
assert.deepEqual(await after(), before);
// A tab that can't be archived refuses the whole save too.
await assert.rejects(as(a, ...save(["x"], [], [B], null, ["nope"])), /could not archive nope: invalid/);
assert.deepEqual(await after(), before);

// Health takes Weight from A and Nutrition from B, plus Applications, in one save. A keeps Lifts;
// B is left with Runs. Nothing needs ungrouping first.
await as(a, ...save([`group:${H}`, `group:${A}`, `group:${B}`, "chess"],
  [group(H, "Health", ["weight", "nutrition", "applications"]), group(A, "Body", ["lifts"]), group(B, "Food", ["runs"], { runs: ["count"] })]));
assert.deepEqual(await as(a, live), [
  { name: "Body", member_ids: ["lifts"] }, { name: "Food", member_ids: ["runs"] }, { name: "Health", member_ids: ["weight", "nutrition", "applications"] },
]);

// Health takes Lifts too: A is emptied and soft-deleted, its row kept.
await as(a, ...save([`group:${H}`, `group:${B}`, "chess"], [group(H, "Health", ["weight", "nutrition", "applications", "lifts"])], [A]));
assert.deepEqual((await as(a, groups)).map(({ name, gone }) => ({ name, gone })), [
  { name: "Body", gone: true }, { name: "Food", gone: false }, { name: "Health", gone: false },
]);
assert.deepEqual(await as(a, order), [{ card_ids: [`group:${H}`, `group:${B}`, "chess"] }]);
// A deleted group's cards are free; a deleted id isn't brought back by a save under that id.
await assert.rejects(as(a, ...save([], [group(A, "Body again", ["chess"])])), /duplicate key/);

// Rows are stored as given, whatever their shape.
const rows = { order: [["weight", "thisWeek"], ["runs", "last"]], anything: { nested: true } };
await as(a, ...save([`group:${H}`], [group(H, "Health", ["weight"], rows)]));
assert.deepEqual((await as(a, groups)).find((g) => g.name === "Health").rows, rows);

// Home-card picks and archived tabs change with the rest; null leaves picks alone.
await as(a, ...save(["chess"], [], [], { weight: ["thisWeek"] }, ["runs", "personal"], []));
assert.deepEqual(await as(a, cards), [{ rows: { weight: ["thisWeek"] } }]);
assert.ok((await as(a, archived))[0].archived_tabs.includes("runs"));
assert.ok((await as(a, archived))[0].archived_tabs.includes("personal"));
assert.ok(!(await as(b, archived))[0].archived_tabs.includes("runs"));
await as(a, ...save(["chess", "runs"], [], [], null, [], ["runs"]));
assert.deepEqual(await as(a, cards), [{ rows: { weight: ["thisWeek"] } }]);
assert.ok(!(await as(a, archived))[0].archived_tabs.includes("runs"));
assert.deepEqual(await as(a, order), [{ card_ids: ["chess", "runs"] }]);
assert.deepEqual(await as(b, cards), [{ rows: {} }]);

await assert.rejects(as(a, "select public.save_dashboard_layout(null, '[]', '{}', null, '{}', '{}')"), /no dashboard order/);
await assert.rejects(db.transaction(async (tx) => {
  await tx.query("set local role anon");
  await tx.query("select public.save_dashboard_layout('{}', '[]', '{}', null, '{}', '{}')");
}), /permission denied/);

await as(a, ...save(["weight", "nutrition", "applications", "lifts", "chess", "runs"], [], [H, B]));
assert.deepEqual(await as(a, live), []);
assert.deepEqual(await trackerRows(), beforeLayoutEdits);

await db.close();
console.log("dashboard layout ok");
