// Checks 20261219100000_health_setup on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/tmp/pg node scripts/check-health-setup.mjs
//
// Verifies:
// - save_health_setup makes the caller's row on the first save and changes only the keys given.
// - The checks refuse an unknown status, screen, focus, direction or pace, and an unknown key.
// - RLS: one user can't read another's row, nor change it, not through the function nor directly.
// - Signed out, nothing can be read or saved.
// - delete_account_rows removes the row with the rest of the user's data.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const A = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const B = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
await applyMigrations(db);
for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"]]) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);

async function as(sub, fn, role = sub ? "authenticated" : "anon") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return fn(tx);
  });
}
const save = (sub, changes) => as(sub, async (tx) => (await tx.query("select public.save_health_setup($1::jsonb) as r", [JSON.stringify(changes)])).rows[0].r);
const read = (sub) => as(sub, async (tx) => (await tx.query("select * from public.health_setup")).rows);
const raw = async (user) => (await db.query("select * from public.health_setup where user_id = $1", [user])).rows[0];
const refused = async (sub, changes) => {
  try {
    const r = await save(sub, changes);
    return r.status === "invalid";
  } catch (e) {
    return /check|violates|invalid input|out of range|overflow/i.test(e.message);
  }
};

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: e.message });
  }
}

await check("the first save makes the caller's row", async () => {
  const r = await save(A, { status: "in_progress", screen: "focus" });
  const row = await raw(A);
  return [r.status === "saved" && row?.status === "in_progress" && row.screen === "focus" && row.focus.length === 0 && row.direction === null, JSON.stringify(row)];
});

await check("a save changes only the keys it gives, and null clears", async () => {
  await save(A, { focus: ["weight", "nutrition", "weight"], direction: "observe", pace: 0.5 });
  await save(A, { screen: "weight_direction" });
  let row = await raw(A);
  const kept = row.status === "in_progress" && row.focus.sort().join() === "nutrition,weight" && row.direction === "observe" && Number(row.pace) === 0.5;
  await save(A, { pace: null, screen: null, status: "done" });
  row = await raw(A);
  return [kept && row.pace === null && row.screen === null && row.status === "done" && row.direction === "observe", JSON.stringify(row)];
});

await check("bad values and unknown keys are refused, and change nothing", async () => {
  const before = JSON.stringify(await raw(A));
  const all = [
    await refused(A, { status: "finished" }),
    await refused(A, { status: null }),
    await refused(A, { screen: "targets" }),
    await refused(A, { focus: ["weight", "cardio"] }),
    await refused(A, { focus: "weight" }),
    await refused(A, { direction: "cut" }),
    await refused(A, { pace: -1 }),
    await refused(A, { pace: 9 }),
    await refused(A, { pace: "fast" }),
    await refused(A, { user_id: B }),
    await refused(A, ["status"]),
  ];
  return [all.every(Boolean) && JSON.stringify(await raw(A)) === before, JSON.stringify(all)];
});

await check("B can't read A's row", async () => {
  const rows = await read(B);
  return [rows.length === 0, JSON.stringify(rows)];
});

await check("B's save makes B's own row and leaves A's alone", async () => {
  const before = JSON.stringify(await raw(A));
  await save(B, { status: "later" });
  const mine = await read(B);
  return [JSON.stringify(await raw(A)) === before && mine.length === 1 && mine[0].user_id === B && mine[0].status === "later", JSON.stringify(mine)];
});

await check("B can't change A's row directly", async () => {
  const before = JSON.stringify(await raw(A));
  const n = await as(B, async (tx) => (await tx.query("update public.health_setup set status = 'skipped' where user_id = $1", [A])).affectedRows);
  return [n === 0 && JSON.stringify(await raw(A)) === before, `updated ${n}`];
});

await check("B can't insert a row for A", async () => {
  await db.query("delete from public.health_setup where user_id = $1", [A]);
  let threw = false;
  try {
    await as(B, (tx) => tx.query("insert into public.health_setup (user_id) values ($1)", [A]));
  } catch {
    threw = true;
  }
  return [threw && !(await raw(A)), ""];
});

await check("signed out, nothing is read or saved", async () => {
  let readFailed = false;
  try {
    await read(null);
  } catch {
    readFailed = true;
  }
  let saveFailed = false;
  try {
    await save(null, { status: "later" });
  } catch {
    saveFailed = true;
  }
  return [readFailed && saveFailed, ""];
});

await check("delete_account_rows removes the row", async () => {
  const r = await as(null, async (tx) => (await tx.query("select public.delete_account_rows($1) as r", [B])).rows[0].r, "service_role");
  return [!(await raw(B)) && r.health_setup === 1, JSON.stringify(r)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
