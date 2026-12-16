import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
try {
  await db.exec(`
    alter table cron.job add column active boolean default true;
    create function cron.alter_job(id bigint, active boolean) returns void language sql as $$
      update cron.job set active = $2 where jobid = $1
    $$;
  `);
  const read = async () => (await db.query("select * from cron.job order by jobid")).rows;
  const original = await read();
  assert.ok(original.length);
  const sql = readFileSync(new URL("./cron-flags.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);
  assert.deepEqual(await read(), original.map(job => ({ ...job, active: false })));
  await db.exec(sql.replace("boolean := false", "boolean := true"));
  assert.deepEqual(await read(), original);
  console.log(`Verified pause and resume for ${original.length} jobs`);
} finally {
  await db.close();
}
