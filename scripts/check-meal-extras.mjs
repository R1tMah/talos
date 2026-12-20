// Checks 20261221100000_meal_extras on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-meal-extras.mjs
//
// A saved meal logged with extras is one write: one undo_actions over its action_ids takes back
// the meal, its extras and its spending, and one Redo brings them all back. A deleted extra
// writes nothing; the old call (no p_extras) and log_saved_spend work as before; and another
// user is untouched. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261221100000_meal_extras.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const DAY = "2026-12-01";

const db = await openLocalDb();
async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, sql, params)).r;

await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);

async function setup(sub) {
  const oats = (await r(sub, "select public.save_food('Oats', 40, 'g', 150, 5) as r")).row.id;
  const banana = (await r(sub, "select public.save_food('Banana', 1, 'banana', 100, 1) as r")).row.id;
  const egg = (await r(sub, "select public.save_food('Egg', 1, 'egg', 70, 6) as r")).row.id;
  const meal = (await r(sub, "select public.save_meal(p_name => 'Bowl', p_aliases => '{}', p_portion_unit => 'bowl', p_calories => 250, p_protein_g => 6, p_price => 4.5) as r")).row.id;
  await r(sub, "select public.set_meal_items($1, $2::jsonb) as r", [meal, JSON.stringify([{ food_id: oats, servings: 1 }, { food_id: banana, servings: 1 }])]);
  return { oats, banana, egg, meal };
}
// Written by prod's current code before this migration, so Undo of it must still work.
const friend = await setup(FRIEND);
const before = await r(FRIEND, "select public.log_saved_meal($1, $2) as r", [DAY, friend.meal]);

await applyMigrations(db, { from: MIGRATION });
const owner = await setup(OWNER);

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const live = async (sub) =>
  (await one(sub, `select (select count(*)::int from public.food_log where deleted_at is null) as food,
                          (select count(*)::int from public.spending where deleted_at is null) as spend`));
// What the app does: announceWrite lists action_id first, then the rest newest first.
const order = (out) => [out.action_id, ...out.action_ids.filter((id) => id !== out.action_id).reverse()];
const undoAll = (sub, ids) => r(sub, "select public.undo_actions($1::uuid[], $2::uuid) as r", [ids, ids[0]]);

let logged;
await check("a meal with extras logs the meal, each extra and the price in one call", async () => {
  logged = await r(OWNER, "select public.log_saved_meal(p_date => $1, p_meal_id => $2, p_extras => $3::jsonb) as r",
    [DAY, owner.meal, JSON.stringify([{ food_id: owner.banana, servings: 1 }, { food_id: owner.egg, servings: 2 }])]);
  const n = await live(OWNER);
  return [
    logged.status === "saved" && logged.extras.length === 2 && logged.action_ids.length === 3
      && logged.action_ids[0] === logged.action_id && logged.extras[1].calories === 140
      && n.food === 3 && n.spend === 1,
    JSON.stringify({ n, ids: logged.action_ids, extras: logged.extras.map((x) => x.description) }),
  ];
});

let redoIds;
await check("one undo_actions over its action_ids takes back the meal, its extras and its spending", async () => {
  const u = await undoAll(OWNER, order(logged));
  redoIds = u.redo_ids;
  const n = await live(OWNER);
  return [u.status === "done" && u.redo_ids.length === 3 && n.food === 0 && n.spend === 0, JSON.stringify({ u, n })];
});

await check("one Redo brings all of them back", async () => {
  const back = [...redoIds].reverse();
  const u = await undoAll(OWNER, back);
  const n = await live(OWNER);
  return [u.status === "done" && n.food === 3 && n.spend === 1, JSON.stringify({ u, n })];
});

await check("an extra deleted since writes nothing and says which", async () => {
  const gone = (await r(OWNER, "select public.save_food('Toast', 1, 'slice', 80, 3) as r")).row.id;
  await r(OWNER, "select public.delete_food($1) as r", [gone]);
  const was = await live(OWNER);
  const out = await r(OWNER, "select public.log_saved_meal(p_date => $1, p_meal_id => $2, p_extras => $3::jsonb) as r",
    [DAY, owner.meal, JSON.stringify([{ food_id: owner.egg, servings: 1 }, { food_id: gone, servings: 1 }])]);
  const n = await live(OWNER);
  return [out.status === "extra_not_found" && out.food_id === gone && n.food === was.food && n.spend === was.spend, JSON.stringify({ out, n })];
});

await check("a bad serving count refuses the whole call", async () => {
  const was = await live(OWNER);
  let code = null;
  await as(OWNER, "select public.log_saved_meal(p_date => $1, p_meal_id => $2, p_extras => $3::jsonb)",
    [DAY, owner.meal, JSON.stringify([{ food_id: owner.egg, servings: 0 }])]).catch((e) => (code = e.code));
  const n = await live(OWNER);
  return [code === "P0001" && n.food === was.food, `${code} ${JSON.stringify(n)}`];
});

await check("the old call, without p_extras, logs the meal alone and its Undo still works", async () => {
  const out = await r(OWNER, "select public.log_saved_meal($1, $2, 1, 'manual', '[]'::jsonb, true, null, true, null) as r", [DAY, owner.meal]);
  const u = await r(OWNER, "select public.undo_action($1) as r", [out.action_id]);
  return [out.status === "saved" && out.extras.length === 0 && out.action_ids.length === 1 && u.status === "done", JSON.stringify({ out: out.action_ids, u: u.status })];
});

await check("log_saved_spend still logs its linked meal", async () => {
  const s = (await r(OWNER, "select public.save_saved_spend('Bowl spot', '{}', 7, 'Food & drink', 'manual', $1) as r", [owner.meal])).row.id;
  const out = await r(OWNER, "select public.log_saved_spend($1, $2) as r", [DAY, s]);
  return [out.status === "saved" && out.food && out.food_action_id === out.action_id, JSON.stringify(out)];
});

await check("Undo of a meal logged before the migration still works", async () => {
  const u = await r(FRIEND, "select public.undo_action($1) as r", [before.action_id]);
  return [u.status === "done", u.status];
});

await check("another user's rows are untouched, and they can't log the owner's meal", async () => {
  const n = await live(FRIEND);
  const out = await r(FRIEND, "select public.log_saved_meal(p_date => $1, p_meal_id => $2) as r", [DAY, owner.meal]);
  const extra = await r(FRIEND, "select public.log_saved_meal(p_date => $1, p_meal_id => $2, p_extras => $3::jsonb) as r",
    [DAY, friend.meal, JSON.stringify([{ food_id: owner.egg, servings: 1 }])]);
  return [n.food === 0 && n.spend === 0 && out.status === "not_found" && extra.status === "extra_not_found", JSON.stringify({ n, out, extra })];
});

for (const c of results) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.id}${c.ok ? "" : `\n     ${c.detail}`}`);
const failed = results.filter((c) => !c.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
