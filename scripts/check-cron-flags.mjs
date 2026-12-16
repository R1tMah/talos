import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localDb } from "./db-local/localDb.mjs";

const db = await localDb();
try {
  const read = async () => (await db.query("select * from cron.job order by jobid")).rows;
  const original = await read();
  assert.deepEqual(original.filter(j => !j.active).map(j => j.jobname).sort(), ["watch-calendar", "watch-refresh"]);
  assert.equal(original.find(j => j.jobname === "push-tick").schedule, "*/15 * * * *");
  const sql = readFileSync(new URL("./cron-flags.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);
  assert.deepEqual(await read(), original.map(job => ({ ...job, active: false })));
  await db.exec(sql.replace("boolean := false", "boolean := true"));
  assert.deepEqual(await read(), original.map(job => ({ ...job, active: true })));
  console.log(`Verified pause and resume for ${original.length} jobs`);
} finally {
  await db.close();
}
