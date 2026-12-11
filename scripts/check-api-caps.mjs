// Checks 20261213100000_api_caps on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-api-caps.mjs
//
// PGLITE_DIR is a folder where `npm i @electric-sql/pglite` was run. Replays every migration,
// then reads and sets caps as the owner, as a user, and as the service role acting for a user
// (utils/supabase/serviceClientFor.ts). Exits 1 if any check fails.

import { localDb } from "./db-local/localDb.mjs";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const OTHER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const THIRD = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const LONG = JSON.stringify({ "claude-haiku-5-5": 100000 });
const db = await localDb();
await db.exec(`insert into auth.users (id) values ('${OWNER}'), ('${OTHER}'), ('${THIRD}') on conflict do nothing`);
await db.exec(`insert into public.settings (user_id, timezone) values ('${OTHER}', 'America/Los_Angeles') on conflict (user_id) do update set timezone = excluded.timezone`);

let failed = 0;
const check = (what, ok) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const as = (sub, role = "authenticated") =>
  db.exec(`reset role; set role ${role}; select set_config('request.jwt.claims', '${JSON.stringify(sub ? { sub, role } : { role })}', false)`);
const refused = async (sql, params) => db.query(sql, params).then(() => false, () => true);
const budget = async (user = null) => (await db.query(`select public.api_budget($1, $2::jsonb) b`, [user, LONG])).rows[0].b;
const usage = (user, tokensIn, out, ago = "0 minutes") =>
  db.query(`insert into public.api_usage (user_id, model, input_tokens, output_tokens, created_at) values ($1, 'claude-haiku-5-5', $2, $3, now() - $4::interval)`, [user, tokensIn, out, ago]);

await db.exec("reset role");
await usage(OTHER, 1000, 100);
await usage(OTHER, 200000, 10);
await usage(OTHER, 7, 7, "40 days");
await usage(THIRD, 5000, 500);

await as(OTHER);
let b = await budget();
check("a user with no row gets the default caps", b.daily_cap === 2 && b.monthly_cap === 20 && b.custom === false && b.owner === false);
check("their budget is theirs", b.user_id === OTHER);
const today = b.usage.filter((u) => u.today);
check("today's calls are summed, long prompts apart", today.length === 2 && today.some((u) => u.long && u.input_tokens === 200000) && today.some((u) => !u.long && u.input_tokens === 1000));
check("last month's call isn't counted", !b.usage.some((u) => u.input_tokens === 7));
const laHour = (iso) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" });
check("the day and month start at 4am in their timezone", laHour(b.day_start) === "04" && laHour(b.month_start) === "04" && laHour(b.month_end) === "04");
check("the month starts on the 1st", new Date(b.month_start).toLocaleString("en-US", { timeZone: "America/Los_Angeles", day: "numeric" }) === "1");
check("a user can't read another user's budget", await refused(`select public.api_budget($1, '{}')`, [THIRD]));
check("a user can't read another user's usage", Number((await db.query(`select count(*)::int n from public.api_usage where user_id = $1`, [THIRD])).rows[0].n) === 0);
check("a user can't set their own cap", await refused(`select public.set_api_caps($1, 100, 1000)`, [OTHER]));
check("a user can't insert a cap row", await refused(`insert into public.api_caps (user_id, daily_usd) values ($1, 100)`, [OTHER]));
check("a user can't update a cap row", await refused(`update public.api_caps set daily_usd = 100`));
check("a user can't delete a cap row", await refused(`delete from public.api_caps`));

await as(OTHER, "service_role");
check("the service role acting for a user reads their budget", (await budget()).user_id === OTHER);
await as(null, "service_role");
check("no user at all is refused", await refused(`select public.api_budget(null, '{}')`));

await as(OWNER);
b = await budget();
check("the owner is never capped", b.owner === true && b.daily_cap === null && b.monthly_cap === null);
check("the owner reads another user's budget", (await budget(THIRD)).usage[0]?.input_tokens === 5000);
const set = (await db.query(`select * from public.set_api_caps($1, 5, null)`, [OTHER])).rows[0];
check("the owner sets a user's caps", Number(set.daily_usd) === 5 && set.monthly_usd === null);
check("the owner can't cap themself", await refused(`select public.set_api_caps($1, 1, 1)`, [OWNER]));
check("a negative cap is refused", await refused(`select public.set_api_caps($1, -1, 1)`, [OTHER]));
check("the owner reads every cap row", Number((await db.query(`select count(*)::int n from public.api_caps`)).rows[0].n) === 1);

await as(OTHER);
b = await budget();
check("a user sees the caps the owner set, null as no cap", Number(b.daily_cap) === 5 && b.monthly_cap === null && b.custom === true);
check("a user reads their own cap row", Number((await db.query(`select count(*)::int n from public.api_caps`)).rows[0].n) === 1);
await as(THIRD);
check("another user doesn't see it", Number((await db.query(`select count(*)::int n from public.api_caps`)).rows[0].n) === 0);

process.exit(failed ? 1 : 0);
