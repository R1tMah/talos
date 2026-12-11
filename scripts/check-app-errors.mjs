// Checks 20261212130000_app_errors on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-app-errors.mjs
//
// PGLITE_DIR is a folder where `npm i @electric-sql/pglite` was run. Replays every migration,
// then logs errors as the service key and reads them as the owner and as another user.
// Exits 1 if any check fails.

import { localDb } from "./db-local/localDb.mjs";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const OTHER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const db = await localDb();
await db.exec(`insert into auth.users (id) values ('${OWNER}'), ('${OTHER}') on conflict do nothing`);

let failed = 0;
const check = (what, ok) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const asService = () => db.exec(`reset role; set role service_role; select set_config('request.jwt.claims', '', false)`);
const asUser = (sub) => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claims', '{"sub":"${sub}","role":"authenticated"}', false)`);
const log = async (fp, user = null) =>
  (await db.query(`select public.log_app_error('server', 'boom ' || $1, $1, $2::uuid, '/x') r`, [fp, user])).rows[0].r;
const count = async (where = "true") => (await db.query(`select count(*)::int n from public.app_errors where ${where}`)).rows[0].n;

await asService();
check("the first of a kind alerts", (await log("a", OTHER)).alert === true);
check("the same kind again doesn't", (await log("a")).alert === false);
check("a new kind within the hour doesn't (once an hour)", (await log("b")).alert === false);
const unknown = await log("c", "00000000-0000-4000-8000-000000000001");
check("an unknown user id is logged without a user", unknown.logged === true);
for (let i = 0; i < 47; i++) await log("a");
check("the 50th of a kind in an hour is logged", (await log("a")).logged === true);
check("the 51st isn't", (await log("a")).logged === false);
await db.exec(`reset role`);
check("50 rows of a kind", (await count(`fingerprint = 'a'`)) === 50);
check("the user is kept", (await count(`user_id = '${OTHER}'`)) === 1);
check("one alert stamped", (await count(`alerted_at is not null`)) === 1);

await db.exec(`update public.app_errors set at = now() - interval '31 days', alerted_at = null`);
await asService();
check("a kind not seen for 30 days alerts again", (await log("a")).alert === true);
await db.exec(`reset role`);
check("rows older than 30 days are pruned", (await count()) === 1);

await asUser(OTHER);
check("another user reads nothing", (await count()) === 0);
const refused = async (sql) => db.query(sql).then(() => false, () => true);
check("another user can't log", await refused(`select public.log_app_error('server', 'x', 'x')`));
check("another user can't insert", await refused(`insert into public.app_errors (source, message, fingerprint) values ('server', 'x', 'x')`));
await asUser(OWNER);
check("the owner reads it all", (await count()) === 1);
check("the owner can't write", await refused(`delete from public.app_errors`) || (await count()) === 1);

process.exit(failed ? 1 : 0);
