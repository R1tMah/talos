import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const a = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const b = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
await db.query("insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')", [a, b]);
const read = (user, sql, args = []) => db.transaction(async (tx) => {
  await tx.query("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
  return (await tx.query(sql, args)).rows[0];
});
const targets = (user, date) => read(user, "select carbs_g, fat_g from public.macro_targets where effective_on <= $1 order by effective_on desc limit 1", [date]);
const save = (user, date, carbs, fat) => read(user, "select public.set_macro_targets($1, $2, $3) as result", [date, carbs, fat]);
try {
  const calorieTargets = await read(a, "select * from public.targets_for('2026-12-19')");
  assert.equal((await save(a, "2026-12-19", 100, 50)).result.status, "saved");
  assert.equal((await save(a, "2026-12-19", 100, 50)).result.status, "unchanged");
  await save(a, "2026-12-20", 120, null);
  assert.deepEqual(await targets(a, "2026-12-19"), { carbs_g: 100, fat_g: 50 });
  assert.deepEqual(await targets(a, "2026-12-20"), { carbs_g: 120, fat_g: null });
  assert.equal(await targets(a, "2026-12-18"), undefined);
  assert.equal(await targets(b, "2026-12-20"), undefined);
  await save(b, "2026-12-20", 80, 40);
  assert.deepEqual(await targets(b, "2026-12-20"), { carbs_g: 80, fat_g: 40 });
  assert.deepEqual(await read(a, "select * from public.targets_for('2026-12-19')"), calorieTargets);
  await assert.rejects(save(a, "2026-12-20", 0, null), { code: "23514" });
  console.log("Effective dates, clearing targets, isolation and existing targets passed.");
} finally {
  await db.close();
}
