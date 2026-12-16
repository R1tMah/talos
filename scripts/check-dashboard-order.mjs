import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
const a = "00000000-0000-4000-8000-0000000000aa";
const b = "00000000-0000-4000-8000-0000000000bb";
await db.query("insert into auth.users (id,email) values ($1,'a@example.com'), ($2,'b@example.com')", [a,b]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}

const read = "select card_ids from public.dashboard_order";
const save = `insert into public.dashboard_order (card_ids) values ($1)
  on conflict (user_id) do update set card_ids = excluded.card_ids returning card_ids`;
const stats = await as(a, "select * from public.home_cards");
await as(a, save, [["runs", "weight"]]);
assert.deepEqual(await as(b, read), []);
assert.deepEqual(await as(b, "update public.dashboard_order set card_ids = '{}' returning card_ids"), []);
await assert.rejects(as(a, "insert into public.dashboard_order (user_id,card_ids) values ($1,'{}')", [b]), /row-level security/);
await as(b, save, [["nutrition"]]);
assert.deepEqual(await as(a, read), [{ card_ids: ["runs", "weight"] }]);
await as(a, save, [[]]);
assert.deepEqual(await as(a, read), [{ card_ids: [] }]);
assert.deepEqual(await as(b, read), [{ card_ids: ["nutrition"] }]);
assert.deepEqual(await as(a, "select * from public.home_cards"), stats);
await db.close();
