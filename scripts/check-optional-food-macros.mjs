import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const owner = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
await db.query("insert into auth.users (id, email) values ($1, 'a@example.com')", [owner]);
const write = (sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: owner, role: "authenticated" })]);
  return (await tx.query("select " + sql + " as result", args)).rows[0].result;
});

try {
  const food = await write("public.save_food('Yogurt', 1, 'cup', 150, 12, p_macros => '{\"carbs\":12.4,\"fat\":0}')");
  assert.equal(food.row.fat_g, 0);
  const scaled = await write("public.log_food_item(current_date, $1, 1.5)", [food.row.id]);
  assert.equal(scaled.row.carbs_g, 18.6);
  const edit = await write("public.update_food($1, 'Yogurt', 1, 'cup', 160, 12, '{}')", [food.row.id]);
  assert.equal(edit.row.carbs_g, 12.4);
  const cleared = await write("public.update_food($1, 'Yogurt', 1, 'cup', 160, 12, '{}', p_macros => '{\"fat\":null}')", [food.row.id]);
  assert.equal(cleared.row.fat_g, null);
  assert.equal(cleared.row.carbs_g, 12.4);

  const meal = await write("public.save_meal('Breakfast', '{}', 'serving', 400, 20, 45, null)");
  const logged = await write("public.log_saved_meal(current_date, $1, 2)", [meal.row.id]);
  assert.equal(logged.row.carbs_g, 90);
  assert.equal(logged.row.fat_g, null);
  const mealEdit = await write("public.update_meal($1, 'Breakfast', '{}', 'serving', 410, 20, null, null, 'save_meal')", [meal.row.id]);
  assert.equal(mealEdit.row.carbs_g, 45);

  const estimated = await write("public.log_food_estimate(current_date, 'Apple', 100, 100, 0, 0, p_macros => '{\"carbs\":25}')");
  assert.equal(estimated.row.carbs_g, 25);
  assert.equal(estimated.row.fat_g, null);
} finally {
  await db.close();
}
console.log("Optional macro writes, scaling, compatibility and unknown values passed.");
