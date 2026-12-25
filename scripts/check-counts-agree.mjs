// 9I-04: Home and the Recruiting overview count opportunities from the opportunities_v1 view; the
// Applications list builds them in TypeScript (opportunitiesFrom over the raw tables). This
// replays every migration on a local copy of the schema (no production access), gives one
// account every shape that matters (custom and removed statuses, a status with no stage, a
// stage chosen by the user, saved, dismissed, applied-then-removed, closed, accepted), and
// checks both read the same opportunities with the same stage, day applied and application,
// so the Applications chips and Home's "Active by stage" rows are one count.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-counts-agree.mjs
//
// Exits 1 if any check fails.

import { registerHooks } from "node:module";
import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

// lib/ imports are extensionless TypeScript; Node strips the types, this finds the files.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec)) {
      try {
        return next(`${spec}.ts`, ctx);
      } catch {}
    }
    return next(spec, ctx);
  },
});
const { opportunitiesFrom } = await import("../lib/opportunity/opportunitiesFrom.ts");
const { activeOpportunities } = await import("../lib/recruiting/metrics/activeOpportunities.ts");
const { groupOf } = await import("../lib/recruiting/groupOf.ts");

const ME = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const db = await openLocalDb();
await applyMigrations(db);
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com')", [ME]);

async function as(sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: ME, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const r = async (sql, params) => (await as(`select ${sql} as r`, params))[0].r;
const save = async (company, day, status) => (await r("public.save_application($1, 'Clerk', $2, $3, null)", [company, day, status])).row;

// Statuses: a user's own with no stage, one they gave a stage, one removed but still on a row.
await r("public.add_application_status('Ghosted')");
await r("public.add_application_status('Phone screen')");
const phone = (await as("select id from public.application_statuses where name = 'Phone screen'"))[0].id;
await r("public.set_application_status_stage($1, 'interview')", [phone]);
await r("public.add_application_status('Old status')");
const old = await save("Old Co", "2026-11-02", "Old status");
const oldId = (await as("select id from public.application_statuses where name = 'Old status'"))[0].id;
await r("public.remove_application_status($1)", [oldId]);

await save("Acme", "2026-12-14", "Applied");
await save("Globex", "2026-12-15", "Assessment");
await save("Initech", "2026-12-16", "Phone screen");
await save("Hooli", "2026-12-01", "Ghosted");
await save("Umbrella", "2026-11-20", "Offer");
await save("Stark", "2026-11-21", "Accepted");
await save("Wayne", "2026-11-22", "Rejected");
await save("Free text", "2026-11-23", "Waiting on HR");
const gone = await save("Removed", "2026-12-17", "Applied");
await r("public.delete_application($1)", [gone.id]);
// Saved, dismissed, and saved-then-applied.
await r("public.add_application_reminder('Saved Co', 'Clerk', '2026-12-18')");
const dismissed = (await r("public.add_application_reminder('Dismissed Co', 'Clerk', '2026-12-18')")).row.id;
await r("public.dismiss_application_reminder($1)", [dismissed]);
const later = (await r("public.add_application_reminder('Later Co', 'Clerk', '2026-12-10')")).row.id;
await r("public.apply_application_reminder($1, '2026-12-19')", [later]);
void old;

const view = await as("select id, stage, closure_reason, applied_on::text, application_id from public.opportunities_v1");
const rows = {
  applications: await as("select id, created_at, deleted_at, company, position, applied_date::text, status, reminder_id, null::text as posting_url, null::text as job_description from public.applications where deleted_at is null"),
  toApply: await as("select id, created_at, deleted_at, company, position, noted_date::text, application_id, reminder_id, null::text as posting_url, null::text as job_description from public.application_reminders where deleted_at is null or application_id is not null"),
  statuses: await as("select id, name, key, deleted_at from public.application_statuses order by position, id"),
  stages: await as("select status_id, stage, closure_reason, deleted_at from public.application_status_stages"),
};
const adapter = opportunitiesFrom(rows);

const results = [];
const check = (id, ok, detail) => results.push({ id, ok, detail });
const key = (o) => `${o.id}|${o.stage}|${o.closureReason ?? o.closure_reason ?? null}|${o.appliedOn ?? o.applied_on ?? null}|${o.applicationId ?? o.application_id ?? null}`;
const a = adapter.map(key).sort();
const v = view.map(key).sort();
check("the view and the adapter read the same opportunities, stages, days applied and applications", JSON.stringify(a) === JSON.stringify(v),
  `adapter ${JSON.stringify(a)}\n     view    ${JSON.stringify(v)}`);
check("removed and dismissed records are in neither; the removed status's row still is", view.length === 11 && !view.some((o) => o.application_id === gone.id),
  `${view.length} rows`);

const homeActive = activeOpportunities(view.map((o) => ({ stage: o.stage, closureReason: o.closure_reason, appliedOn: o.applied_on, applicationId: o.application_id })));
const chips = { saved: 0, applied: 0, in_progress: 0, unclassified: 0, closed: 0 };
for (const o of adapter) chips[groupOf(o.stage)] += 1;
const b = homeActive.byStage;
check("Home's Active by stage and the Applications chips agree",
  chips.saved === b.saved && chips.applied === b.applied && chips.in_progress === b.assessment + b.interview + b.offer
    && chips.unclassified === b.unclassified && adapter.length - chips.closed === homeActive.total,
  `home ${JSON.stringify(homeActive)} chips ${JSON.stringify(chips)}`);
check("a status with no stage is unclassified, never applied; a user-chosen stage is used", b.unclassified === 3 && b.interview === 1,
  JSON.stringify(b));

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
process.exit(failed ? 1 : 0);
