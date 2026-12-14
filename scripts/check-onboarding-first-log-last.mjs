// Checks 20261214100000_onboarding_first_log_last on a local copy of the schema: no
// production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-onboarding-first-log-last.mjs

import { localDb } from "./db-local/localDb.mjs";

const A = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const B = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await localDb();
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com') on conflict do nothing`);

let failed = 0;
const check = (what, ok) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const as = (sub) =>
  db.exec(`reset role; set role authenticated; select set_config('request.jwt.claims', '{"sub":"${sub}","role":"authenticated"}', false)`);

await as(A);
await db.query(`select public.update_onboarding('{"step": "first_log"}')`);
const rA = (await db.query(`select public.record_first_log('chat') r`)).rows[0].r;
check("first_log moves to done and stamps first_log_at + done_at", rA.row.step === "done" && !!rA.row.first_log_at && !!rA.row.done_at);

await as(B);
await db.query(`select public.update_onboarding('{"step": "finish"}')`);
const rB = (await db.query(`select public.record_first_log('chat') r`)).rows[0].r;
check("finish stays at finish (not moved back or done)", rB.row.step === "finish" && !!rB.row.first_log_at && rB.row.done_at === null);

console.log(`\n${2 - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
