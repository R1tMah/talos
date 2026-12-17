import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
try {
  await db.exec(`
    insert into vault.decrypted_secrets values ('watch_refresh_url','https://example.org/api/watch/refresh'), ('watch_cron_secret','test');
    update public.weekly_email set enabled=true, send_day=0, send_hour=9, last_sent_on=null;
    update public.settings set timezone='America/New_York';
  `);
  // Freeze only the local function's clock at the spring DST transition.
  const def = (await db.query("select pg_get_functiondef('public.weekly_email_tick()'::regprocedure) as sql")).rows[0].sql;
  const tick = async (at, expected) => {
    await db.exec(def.replaceAll("now()", `timestamptz '${at}+00'`));
    assert.equal((await db.query("select public.weekly_email_tick() as id")).rows[0].id, expected, at);
  };
  await tick("2026-03-08 12:59", null);
  await tick("2026-03-08 13:00", 0);
  await tick("2026-03-08 13:15", 0);
  await tick("2026-03-09 04:15", null);
  await tick("2026-03-09 15:00", null);
  await db.exec("update public.weekly_email set last_sent_on='2026-03-08'");
  await tick("2026-03-08 13:15", null);
  await db.exec("update public.weekly_email set enabled=false, last_sent_on=null");
  await tick("2026-03-08 13:15", null);
  await db.exec("update public.weekly_email set enabled=true; update public.settings set timezone='invalid/zone'");
  await tick("2026-03-08 13:15", null);
  const other = "99999999-9999-4999-8999-999999999999";
  await db.query("insert into auth.users (id,email) values ($1,'other@example.org')", [other]);
  await db.query("select public.provision_user($1)", [other]);
  await db.query("update public.settings set timezone='Asia/Kathmandu' where user_id=$1", [other]);
  await db.query("update public.weekly_email set enabled=true, send_day=0, send_hour=9 where user_id=$1", [other]);
  await tick("2026-03-08 03:14", null);
  await tick("2026-03-08 03:15", 0);
  await db.query("insert into public.account_access (user_id,disabled_at) values ($1,now()) on conflict (user_id) do update set disabled_at=now()", [other]);
  await tick("2026-03-08 03:15", null);
  console.log("Weekly eligibility passed");
} finally {
  await db.close();
}
