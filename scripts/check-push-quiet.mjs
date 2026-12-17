import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
try {
  const def = (await db.query("select pg_get_functiondef('public.push_tick()'::regprocedure) as sql")).rows[0].sql;
  const tick = async (utc, expected, reason) => {
    await db.exec(def.replaceAll("now()", `timestamptz '${utc}+00'`));
    // The local pg_net stub returns 0 for an HTTP request, null means none.
    assert.equal((await db.query("select public.push_tick() as id")).rows[0].id, expected, reason);
  };
  await db.exec(`
    insert into vault.decrypted_secrets values ('watch_refresh_url','https://example.org/api/watch/refresh'), ('watch_cron_secret','test');
    update public.settings set timezone='America/New_York', chess_username=null;
  `);
  await tick("2026-03-08 15:00", null, "no devices");
  await db.exec(`
    insert into public.push_subscriptions(user_id,endpoint,p256dh,auth)
      select user_id,'https://example.org/owner','test','test' from public.settings;
    update public.push_settings set quiet_start='22:00', quiet_end='08:00';
  `);
  await tick("2026-03-08 02:59", 0, "before overnight");
  await tick("2026-03-08 03:00", null, "inclusive start");
  await tick("2026-03-08 11:59", null, "after DST change");
  await tick("2026-03-08 12:00", 0, "exclusive end");
  await db.exec("update public.push_settings set quiet_start='08:00'");
  await tick("2026-03-08 12:00", 0, "equal times disable quiet hours");
  await db.exec("update public.push_settings set quiet_end='12:00'");
  await tick("2026-03-08 16:00", 0, "daytime end");
  await tick("2026-03-08 12:00", null, "daytime start");
  const other = "99999999-9999-4999-8999-999999999999";
  await db.query("insert into auth.users (id,email) values ($1,'other@example.org')", [other]);
  await db.query("select public.provision_user($1)", [other]);
  await db.query("update public.settings set timezone='Asia/Kathmandu' where user_id=$1", [other]);
  await db.query("insert into public.push_subscriptions(user_id,endpoint,p256dh,auth) values ($1,'https://example.org/other','test','test')", [other]);
  await tick("2026-03-08 12:00", 0, "second user awake");
  await db.query("insert into public.account_access (user_id,disabled_at) values ($1,now()) on conflict (user_id) do update set disabled_at=now()", [other]);
  await tick("2026-03-08 12:00", null, "awake user disabled");
  await db.exec("update public.settings set timezone='invalid/zone'");
  await tick("2026-03-08 12:00", 0, "invalid zone falls back to route");
  await db.exec("update public.push_subscriptions set deleted_at=now(); update public.settings set chess_username='player', timezone='America/New_York'");
  await tick("2026-03-08 16:00", null, "no live devices or chess marks");
  await db.exec("update public.push_settings set chess_since=123");
  await tick("2026-03-08 12:00", 0, "reset mark even during quiet hours");
  console.log("Push eligibility passed");
} finally {
  await db.close();
}
