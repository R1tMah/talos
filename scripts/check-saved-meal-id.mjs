// Checks 20261221110000_food_log_saved_meal_id and 20261221120000_backfill_saved_meal_id on a
// local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-saved-meal-id.mjs
//
// New saved-meal logs carry the meal's id and keep it through a rename, Undo and Redo. The
// backfill links old rows only when their name names exactly one live meal of the same user
// (exact first, then case ignored), leaves the rest null, changes nothing else, and a second run
// changes nothing. Undo of food_log actions logged before the column still works. Exits 1 if any
// check fails.

import { readFileSync } from "node:fs";
import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const A = "20261221110000_food_log_saved_meal_id.sql";
const B = "20261221120000_backfill_saved_meal_id.sql";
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
const r = async (sub, sql, params) => (await as(sub, sql, params))[0].r;
const newMeal = async (sub, name) =>
  (await r(sub, "select public.save_meal(p_name => $1, p_aliases => '{}', p_portion_unit => 'bowl', p_calories => 500, p_protein_g => 30) as r", [name])).row.id;
const logMeal = (sub, meal) => r(sub, "select public.log_saved_meal(p_date => $1, p_meal_id => $2) as r", [DAY, meal]);
const rename = (sub, meal, name) =>
  r(sub, "select public.update_meal(p_id => $1, p_name => $2, p_aliases => '{}', p_portion_unit => 'bowl', p_calories => 500, p_protein_g => 30, p_carbs_g => null, p_fat_g => null) as r", [meal, name]);

// ---- Before the column: what prod has now ----
await applyMigrations(db, { to: A });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);

const m = {
  bowl: await newMeal(OWNER, "Bowl"),
  wrapExact: await newMeal(OWNER, "Wrap"),
  shake: await newMeal(OWNER, "Shake"),
  dup1: await newMeal(OWNER, "Dup"),
  pie1: await newMeal(OWNER, "Pie"),
  gone: await newMeal(OWNER, "Old name"),
  friendBowl: await newMeal(FRIEND, "Bowl"),
};
const old = {
  bowl: await logMeal(OWNER, m.bowl),
  wrap: await logMeal(OWNER, m.wrapExact),
  deleted: await logMeal(OWNER, m.bowl),
  dup: await logMeal(OWNER, m.dup1),
  pie: await logMeal(OWNER, m.pie1),
  gone: await logMeal(OWNER, m.gone),
  friend: await logMeal(FRIEND, m.friendBowl),
};
const deletion = await r(OWNER, "select public.delete_food_entry($1) as r", [old.deleted.row.id]);
// Make the names what the backfill has to sort out.
// saved_meals_name_unique (user_id, lower(name), live meals) makes a twin impossible in real
// data, so every real row has at most one match. The backfill still refuses ambiguous names, in
// case that index ever goes: drop it in this throwaway copy to plant twins and prove it.
await db.query("drop index public.saved_meals_name_unique");
const twin = (name) =>
  db.query("insert into public.saved_meals (user_id, name, portion_unit, calories, protein_g) values ($1, $2, 'bowl', 500, 30)", [OWNER, name]);
await twin("wrap"); // a case-only twin: "Wrap" rows still match the exact one
await twin("Dup"); // two exact: ambiguous
await twin("pie"); // "Pie" exact still unique
await db.query("update public.saved_meals set name = 'PIE' where id = $1", [m.pie1]); // now "Pie" rows: no exact, two by case ("PIE", "pie"): ambiguous
await rename(OWNER, m.gone, "New name"); // no match at all
const shakeRow = await logMeal(OWNER, m.shake);
await as(OWNER, "update public.food_log set saved_meal_name = 'SHAKE' where id = $1", [shakeRow.row.id]); // by case only, unique
const shakeAction = (await db.query("select id from public.actions where row_id = $1 and table_name = 'food_log'", [shakeRow.row.id])).rows[0].id;
// That direct update isn't logged; line the action up with the row so its Undo isn't a conflict for another reason.
await db.query("update public.actions set after = after || '{\"saved_meal_name\": \"SHAKE\"}' where id = $1", [shakeAction]);

const snapshot = async () =>
  (await db.query("select id, to_jsonb(l) - 'saved_meal_id' as rest from public.food_log l order by id")).rows.map((x) => JSON.stringify(x));
const actionsSnapshot = async () =>
  (await db.query("select id, before, after from public.actions where table_name = 'food_log' order by id")).rows.map((x) => JSON.stringify(x));
const before = await snapshot();

// ---- The column, then the backfill ----
await applyMigrations(db, { from: A, to: B });
const conflictWithoutB = (await r(OWNER, "select public.undo_action($1) as r", [old.bowl.action_id])).status;
await applyMigrations(db, { from: B });

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const idOf = async (row) => (await db.query("select saved_meal_id from public.food_log where id = $1", [row.row.id])).rows[0].saved_meal_id;

await check("without the backfill's key fill, Undo of an older food action is a conflict (why B ships with A)", async () => [conflictWithoutB === "conflict", conflictWithoutB]);

await check("the backfill links unique names: exact, exact despite a case twin, and case-only", async () => {
  const got = [await idOf(old.bowl), await idOf(old.wrap), await idOf(shakeRow), await idOf(old.friend)];
  return [got[0] === m.bowl && got[1] === m.wrapExact && got[2] === m.shake && got[3] === m.friendBowl, JSON.stringify(got)];
});

await check("a soft-deleted row is linked too, and stays deleted", async () => {
  const row = (await db.query("select saved_meal_id, deleted_at from public.food_log where id = $1", [old.deleted.row.id])).rows[0];
  return [row.saved_meal_id === m.bowl && row.deleted_at !== null, JSON.stringify(row)];
});

await check("ambiguous and unmatched names stay null", async () => {
  const got = [await idOf(old.dup), await idOf(old.pie), await idOf(old.gone)];
  return [got.every((x) => x === null), JSON.stringify(got)];
});

await check("no other column of any food_log row changed", async () => {
  const after = await snapshot();
  return [JSON.stringify(after) === JSON.stringify(before), `${before.length} rows`];
});

await check("counts: 5 rows linked, 3 left null", async () => {
  const c = (await db.query(`select count(*) filter (where saved_meal_id is not null)::int as set,
                                    count(*) filter (where saved_meal_id is null and saved_meal_name is not null)::int as left
                             from public.food_log`)).rows[0];
  return [c.set === 5 && c.left === 3, JSON.stringify(c)];
});

await check("running the backfill again changes nothing", async () => {
  const rows = await snapshot(), acts = await actionsSnapshot();
  const ids = (await db.query("select id, saved_meal_id from public.food_log order by id")).rows;
  await db.exec(readFileSync(new URL(`../supabase/migrations/${B}`, import.meta.url), "utf8"));
  const ids2 = (await db.query("select id, saved_meal_id from public.food_log order by id")).rows;
  return [
    JSON.stringify(rows) === JSON.stringify(await snapshot()) && JSON.stringify(acts) === JSON.stringify(await actionsSnapshot())
      && JSON.stringify(ids) === JSON.stringify(ids2),
    "",
  ];
});

await check("Undo of older actions works: a linked row, an unlinked one and a case-only one", async () => {
  const u = [
    await r(OWNER, "select public.undo_action($1) as r", [old.bowl.action_id]),
    await r(OWNER, "select public.undo_action($1) as r", [old.dup.action_id]),
    await r(OWNER, "select public.undo_action($1) as r", [shakeAction]),
  ];
  return [u.every((x) => x.status === "done"), JSON.stringify(u.map((x) => x.status))];
});

await check("Undo of an older delete brings the row back with its link", async () => {
  const u = await r(OWNER, "select public.undo_action($1) as r", [deletion.action_id]);
  const row = (await db.query("select saved_meal_id, deleted_at from public.food_log where id = $1", [old.deleted.row.id])).rows[0];
  return [u.status === "done" && row.deleted_at === null && row.saved_meal_id === m.bowl, JSON.stringify({ u: u.status, row })];
});

let fresh;
await check("a new log carries the meal's id", async () => {
  fresh = await logMeal(OWNER, m.bowl);
  return [fresh.row.saved_meal_id === m.bowl, JSON.stringify(fresh.row)];
});

await check("a new log with extras carries it on the meal's row only", async () => {
  const oats = (await r(OWNER, "select public.save_food('Oats', 40, 'g', 150, 5) as r")).row.id;
  const out = await r(OWNER, "select public.log_saved_meal(p_date => $1, p_meal_id => $2, p_extras => $3::jsonb) as r",
    [DAY, m.bowl, JSON.stringify([{ food_id: oats, servings: 1 }])]);
  return [out.row.saved_meal_id === m.bowl && out.extras[0].saved_meal_id === null, JSON.stringify(out.extras[0])];
});

await check("a rename keeps the link (Recent matches by it)", async () => {
  await rename(OWNER, m.bowl, "Big bowl");
  return [(await idOf(fresh)) === m.bowl && (await idOf(old.bowl)) === m.bowl, ""];
});

await check("Undo and Redo of a new log keep the id", async () => {
  const u = await r(OWNER, "select public.undo_action($1) as r", [fresh.action_id]);
  const re = await r(OWNER, "select public.undo_action($1) as r", [u.redo_id]);
  const row = (await db.query("select saved_meal_id, deleted_at from public.food_log where id = $1", [fresh.row.id])).rows[0];
  return [u.status === "done" && re.status === "done" && row.deleted_at === null && row.saved_meal_id === m.bowl, JSON.stringify(row)];
});

await check("log_saved_spend's meal row carries the id too", async () => {
  const s = (await r(OWNER, "select public.save_saved_spend('Shake bar', '{}', 6, 'Food & drink', 'manual', $1) as r", [m.shake])).row.id;
  const out = await r(OWNER, "select public.log_saved_spend($1, $2) as r", [DAY, s]);
  return [out.food?.saved_meal_id === m.shake, JSON.stringify(out.food)];
});

for (const c of results) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.id}${c.ok ? "" : `\n     ${c.detail}`}`);
const failed = results.filter((c) => !c.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
