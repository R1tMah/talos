import assert from "node:assert/strict";
import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261216160000_long_term_reminders_owner_only.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await db.query("select public.provision_user($1)", [FRIEND]);

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role authenticated`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows[0];
  });
}
const add = "select public.add_reminder('test', null, current_date, 'manual', $1) as result";
await as(FRIEND, add, ["2020-01-01"]);
await applyMigrations(db, { from: MIGRATION });

assert.equal((await as(FRIEND, "select count(*)::int as n from public.open_reminders")).n, 0);
assert.equal((await as(FRIEND, "select count(*)::int as n from public.open_long_term_reminders")).n, 0);
await assert.rejects(as(FRIEND, add, ["2030-01-01"]), { code: "42501" });
const ordinary = (await as(FRIEND, add, [null])).result;
assert.equal(ordinary.status, "saved");
await assert.rejects(as(FRIEND, "select public.update_reminder($1, 'test', null, 'manual', current_date)", [ordinary.row.id]), { code: "42501" });
assert.equal((await as(OWNER, add, ["2030-01-01"])).result.status, "saved");
assert.equal((await as(OWNER, "select count(*)::int as n from public.open_long_term_reminders")).n, 1);
assert.equal((await db.query("select count(*)::int as n from public.reminders where user_id = $1 and surface_date is not null", [FRIEND])).rows[0].n, 1);
await db.close();
