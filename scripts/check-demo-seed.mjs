// Runs the demo seed against a local copy of the schema (PGlite): no production access.
//
//   PGLITE_DIR=/path/outside/repo node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-demo-seed.mjs
//
// The owner's rows are written before the ownership migration, as in
// check-user-isolation.mjs, including an open "to apply" entry for a company the demo also
// applies to (the application triggers match those by company name). Then the seed runs as
// the demo user, the way npm run demo-seed does, and the checks below show the owner's rows
// are byte-for-byte unchanged, the demo user sees only its own, and --reset removes exactly
// the demo user's rows. Exits 1 if any check fails.

import { comparableLink } from "../lib/capture/comparableLink.ts";
import { comparableName } from "../lib/capture/comparableName.ts";
import { logicalDateIn } from "../lib/date.ts";
import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";
import { buildDemoData, DEMO_TIMEZONE } from "./demo/demoData.mjs";
import { OWNED_TABLES } from "./demo/ownedTables.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";
import { seedDemo } from "./demo/seedDemo.mjs";
import { DUPE_LINK } from "./personas/dupesPersona.mjs";
import { PERSONAS } from "./personas/PERSONAS.mjs";
import { personaWriter } from "./personas/personaWriter.mjs";
import { resetPersonaAccount } from "./personas/resetPersonaAccount.mjs";

const OWNERSHIP = "20261211100000_user_ownership.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const DEMO = "d3d3d3d3-0000-4000-8000-000000000001";
const DAY = "2026-12-01";

const db = await openLocalDb();
await applyMigrations(db, { to: OWNERSHIP });

async function as(sub, fn) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${sub ? "authenticated" : "service_role"}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role: "authenticated" } : { role: "service_role" })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = []) => (await as(sub, (tx) => tx.query(sql, params))).rows[0];

// The local stand-in for supabaseAdapter, all through the service key with no user: the rows
// name their user, and the triggers they fire must act for that user, not the caller.
const q = (c) => `"${c.replace(/"/g, '""')}"`;
const local = {
  async insert(table, rows) {
    const cols = Object.keys(rows[0]).map(q).join(", ");
    await as(null, (tx) => tx.query(`insert into public.${q(table)} (${cols}) select ${cols} from jsonb_populate_recordset(null::public.${q(table)}, $1::jsonb)`, [JSON.stringify(rows)]));
  },
  async deleteRows(table, filter) {
    const [[column, value], ...rest] = Object.entries(filter);
    if (rest.length) throw new Error("one filter column only");
    return (await as(null, (tx) => tx.query(`delete from public.${q(table)} where ${q(column)} = $1`, [value]))).affectedRows;
  },
};

// ---- The owner's data ---------------------------------------------------------------------
await db.query("insert into public.lc_catalog (title, difficulty, topic) values ('Two Sum', 'Easy', 'Arrays')");
await one(OWNER, "select public.save_weight($1, 180.5) as r", [DAY]);
await one(OWNER, "select public.log_food($1, 'Oats', 300, 10) as r", [DAY]);
await one(OWNER, "select public.add_note('journal', $1, 'A day') as r", [DAY]);
await one(OWNER, "select public.log_spending($1, 12.5, 'Lunch', 'Groceries') as r", [DAY]);
await one(OWNER, "select public.set_targets($1, 2100, 165) as r", [DAY]);
await one(OWNER, "insert into public.application_reminders (noted_date, company, position) values ($1, 'Northwind Labs', 'Software Engineer, New Grad') returning id", [DAY]);
await applyMigrations(db, { from: OWNERSHIP });

// Owned means it has a user_id: lc_catalog is shared, and account_deletions names users that no longer exist.
const owned = (await db.query(`select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)).rows.map((r) => r.relname);

// Every table's rows of one user, as one hash: any change to any of them changes it.
async function fingerprint(user) {
  const out = {};
  for (const t of owned) {
    out[t] = (await db.query(`select count(*)::int as n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.${q(t)} x where user_id = $1`, [user])).rows[0].h;
  }
  out.lc_catalog = (await db.query("select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.lc_catalog x")).rows[0].h;
  return out;
}
async function rowsOf(user) {
  let n = 0;
  for (const t of owned) n += (await db.query(`select count(*)::int as n from public.${q(t)} where user_id = $1`, [user])).rows[0].n;
  return n;
}

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const sameAs = (before, after) => Object.keys(before).filter((t) => before[t] !== after[t]);

const ownerBefore = await fingerprint(OWNER);
await check("the owner has rows to protect", async () => [(await rowsOf(OWNER)) > 50]);
await check("the owner's open Northwind Labs entry is open before the seed", async () =>
  [(await one(OWNER, "select count(*)::int as n from public.open_application_reminders where company = 'Northwind Labs'")).n === 1]);

// ---- Seed ---------------------------------------------------------------------------------
await db.query("insert into auth.users (id, email) values ($1, 'demo@talos.app')", [DEMO]);
const today = logicalDateIn(DEMO_TIMEZONE);
const data = buildDemoData({ userId: DEMO, today });
let written = {};
await check("the seed succeeds", async () => {
  // Signing up provisioned default settings and lists, which the demo data replaces.
  await resetDemoUser(local, DEMO);
  written = await seedDemo(local, data);
  return [true];
});

await check("the owner's rows are unchanged by the seed", async () => {
  const diff = sameAs(ownerBefore, await fingerprint(OWNER));
  return [diff.length === 0, diff.join(", ")];
});
await check("the owner's Northwind Labs entry is still open (the demo's application didn't close it)", async () =>
  [(await one(OWNER, "select count(*)::int as n from public.open_application_reminders where company = 'Northwind Labs'")).n === 1]);

const wrongCount = [];
for (const [t, rows] of data.tables) {
  const n = (await one(DEMO, `select count(*)::int as n from public.${q(t)}`)).n;
  if (n !== rows.length) wrongCount.push(`${t}: ${n} of ${rows.length}`);
}
await check("the demo user sees every row written, table by table", async () => [wrongCount.length === 0, wrongCount.join(", ")]);

const foreign = [];
for (const t of owned) {
  try {
    const n = (await one(DEMO, `select count(*)::int as n from public.${q(t)} where user_id <> $1`, [DEMO])).n;
    if (n) foreign.push(`${t}: ${n}`);
  } catch {
    // A table the signed-in role can't read at all (as for every user) shows them nothing.
  }
}
await check("the demo user sees no one else's rows", async () => [foreign.length === 0, foreign.join(", ")]);
await check("the owner sees none of the demo user's rows", async () => {
  const leaked = [];
  for (const t of owned) {
    try {
      const n = (await one(OWNER, `select count(*)::int as n from public.${q(t)} where user_id = $1`, [DEMO])).n;
      if (n) leaked.push(`${t}: ${n}`);
    } catch {
      // unreadable for the owner too
    }
  }
  return [leaked.length === 0, leaked.join(", ")];
});

const { meta } = data;
await check("each logged day stored the demo user's own phase targets", async () => {
  const r = await one(DEMO, `select count(*)::int as days,
      count(*) filter (where calorie_target = case when logical_date < $1 then $2::int else $3::int end)::int as right_target
    from public.daily_targets`, [meta.maintainFrom, meta.cut.calories, meta.maintain.calories]);
  return [r.days === 90 && r.right_target === 90, JSON.stringify(r)];
});
await check("daily_totals shows 90 days for the demo user", async () => [(await one(DEMO, "select count(*)::int as n from public.daily_totals")).n === 90]);
await check("today's targets for the demo user are the Maintain phase", async () => {
  const r = await one(DEMO, "select * from public.targets_for($1)", [today]);
  return [r.calorie_target === meta.maintain.calories, JSON.stringify(r)];
});
await check("every application's status is one of the demo user's statuses", async () =>
  [(await one(DEMO, "select count(*)::int as n from public.applications a where not exists (select 1 from public.application_statuses s where s.name = a.status)")).n === 0]);
await check("the redo queue has entries", async () => [(await one(DEMO, "select count(*)::int as n from public.redo_queue")).n > 0]);
await check("open reminders: two overdue, two due within three days", async () => {
  const r = await one(DEMO, "select count(*) filter (where due_date < $1)::int as overdue, count(*) filter (where due_date between $1 and $1::date + 3)::int as soon from public.open_reminders", [today]);
  return [r.overdue === 2 && r.soon === 2, JSON.stringify(r)];
});
await check("the to-apply list has five open entries", async () => [(await one(DEMO, "select count(*)::int as n from public.open_application_reminders")).n === 5]);

// ---- Reset --------------------------------------------------------------------------------
await check("reset refuses the owner's id and deletes nothing", async () => {
  const before = await rowsOf(OWNER);
  const refused = await resetDemoUser(local, OWNER).then(() => false, () => true);
  return [refused && (await rowsOf(OWNER)) === before];
});
await check("reset removes every demo row", async () => {
  await resetDemoUser(local, DEMO);
  const left = await rowsOf(DEMO);
  return [left === 0, `${left} left`];
});
await check("the owner's rows are unchanged by the reset", async () => {
  const diff = sameAs(ownerBefore, await fingerprint(OWNER));
  return [diff.length === 0, diff.join(", ")];
});
await check("the seed runs again after a reset, the same rows", async () => {
  const again = await seedDemo(local, buildDemoData({ userId: DEMO, today }));
  return [JSON.stringify(again) === JSON.stringify(written)];
});
await check("every owned table is in the reset's list", async () => {
  const missing = owned.filter((t) => !OWNED_TABLES.includes(t));
  return [missing.length === 0, missing.join(", ")];
});

// ---- Personas -----------------------------------------------------------------------------
// The local stand-in for supabasePersonaDb: every call as the persona, with RLS.
const personaDb = (sub) => ({
  rpc: (fn, args) => as(sub, async (tx) => {
    const names = Object.keys(args);
    const values = names.map((n) => (args[n] !== null && typeof args[n] === "object" && !Array.isArray(args[n]) ? JSON.stringify(args[n]) : args[n]));
    return (await tx.query(`select public.${q(fn)}(${names.map((n, i) => `${q(n)} => $${i + 1}`).join(", ")}) as r`, values)).rows[0].r;
  }),
  rows: (table) => as(sub, async (tx) => (await tx.query(`select * from public.${q(table)}`)).rows),
  upload: (bucket, path, bytes, type) => as(sub, (tx) => tx.query("insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)",
    [bucket, path, sub, JSON.stringify({ size: bytes.length, mimetype: type })])),
});
const resetDb = {
  storagePaths: async (user) => (await as(null, (tx) => tx.query("select * from public.account_storage_paths($1)", [user]))).rows,
  removeFiles: (bucket, paths) => as(null, (tx) => tx.query("delete from storage.objects where bucket_id = $1 and name = any($2)", [bucket, paths])),
  deleteAccountRows: async (user, files) => (await as(null, (tx) => tx.query("select public.delete_account_rows($1, $2) as r", [user, files]))).rows[0].r,
  deleteUser: (user) => db.query("delete from auth.users where id = $1", [user]),
};

const personaId = Object.fromEntries(PERSONAS.map((p, k) => [p.name, `9e9e9e9e-0000-4000-8000-${String(k + 1).padStart(12, "0")}`]));
async function seedPersona(persona) {
  const user = personaId[persona.name];
  await db.query("insert into auth.users (id, email) values ($1, $2)", [user, `9i-${persona.name}@talos.app`]);
  const w = personaWriter(personaDb(user), { userId: user, today: logicalDateIn(persona.timezone) });
  await persona.seed(w);
  return w.calls;
}
const demoBefore = await fingerprint(DEMO);
for (const persona of PERSONAS) await check(`persona ${persona.name} signs up and seeds cleanly`, async () => [await seedPersona(persona)]);

const as9i = (name, sql, params = []) => one(personaId[name], sql, params);
const count = async (name, sql, params = []) => (await as9i(name, `select count(*)::int as n from ${sql}`, params)).n;
await check("the owner's and the demo user's rows are unchanged by the personas", async () => {
  const diff = [...sameAs(ownerBefore, await fingerprint(OWNER)), ...sameAs(demoBefore, await fingerprint(DEMO))];
  return [diff.length === 0, diff.join(", ")];
});
await check("each persona sees only its own rows, in every table", async () => {
  const leaks = [];
  for (const name of Object.keys(personaId)) {
    for (const t of owned) {
      try {
        const n = await count(name, `public.${q(t)} where user_id <> $1`, [personaId[name]]);
        if (n) leaks.push(`${name} sees ${n} in ${t}`);
      } catch {
        // a table no signed-in user can read
      }
    }
  }
  return [leaks.length === 0, leaks.join(", ")];
});

await check("fresh: onboarding at its first question, the new-account statuses, no records", async () => {
  const r = await as9i("fresh", `select (select step from public.onboarding) as step, (select done_at from public.onboarding) as done,
    (select count(*)::int from public.application_statuses) as statuses, (select count(*)::int from public.opportunities_v1) as jobs,
    (select count(*)::int from public.contacts) as contacts, (select count(*)::int from public.documents) as docs`);
  return [r.step === "intent" && r.done === null && r.statuses === 8 && r.jobs + r.contacts + r.docs === 0, JSON.stringify(r)];
});

await check("nontech: 15 jobs over every stage, a general Career setup, resumes only as uploaded files", async () => {
  const r = await as9i("nontech", `select (select count(*)::int from public.opportunities_v1) as jobs,
    (select array_agg(distinct coalesce(stage, 'none') order by coalesce(stage, 'none')) from public.opportunities_v1) as stages,
    (select archived_tabs @> array['leetcode', 'sysdesign', 'aiassisted', 'behavioral'] and not archived_tabs && array['applications', 'callbacks', 'prep', 'contacts', 'resume'] from public.settings) as general,
    (select count(*)::int from public.document_versions where format <> 'file') as not_files, (select count(*)::int from public.resume_templates) as bases,
    (select count(*)::int from public.opportunity_documents) as linked`);
  return [r.jobs === 15 && r.stages.join() === "applied,assessment,closed,interview,offer,saved" && r.general && r.not_files === 0 && r.bases === 0 && r.linked > 0, JSON.stringify(r)];
});
await check("nontech: a three-round interview whose last round is ahead on New York time", async () => {
  const r = await as9i("nontech", `select count(*)::int as rounds, count(*) filter (where e.time_zone = 'America/New_York' and e.status = 'scheduled' and c.logical_date > $1)::int as ny_ahead
    from public.interview_events e join public.callbacks c on c.id = e.callback_id
    where e.opportunity_id = (select id from public.opportunities_v1 where organization = 'Lakeshore General Hospital')`, [logicalDateIn("America/Chicago")]);
  return [r.rounds === 3 && r.ny_ahead === 1, JSON.stringify(r)];
});
await check("nontech: contacts linked to jobs, one follow-up overdue and one ahead", async () => {
  const today = logicalDateIn("America/Chicago");
  const r = await as9i("nontech", `select (select count(*)::int from public.contact_opportunities) as links,
    (select count(*)::int from public.contacts c join public.reminders r on r.id = c.reminder_id where r.due_date < $1) as overdue,
    (select count(*)::int from public.contacts c join public.reminders r on r.id = c.reminder_id where r.due_date > $1) as ahead`, [today]);
  return [r.links === 3 && r.overdue === 1 && r.ahead === 1, JSON.stringify(r)];
});

await check("swe: custom statuses with stages, one left unclassified and in use", async () => {
  const r = await as9i("swe", `select (select array_agg(name order by position) from public.application_statuses where deleted_at is null) as names,
    (select count(*)::int from public.opportunities_v1 where stage is null) as unclassified,
    (select count(*)::int from public.opportunities_v1 where status_label = 'OA Stage' and stage = 'assessment') as oa`);
  return [r.names.includes("OA Stage") && !r.names.includes("Assessment") && r.names.includes("On hold") && r.unclassified === 1 && r.oa === 1, JSON.stringify(r)];
});
await check("swe: a job's current status differs from where its logged history passed", async () => {
  const r = await as9i("swe", `select a.status, array_agg(distinct x.after->>'status') as past from public.applications a
    join public.actions x on x.table_name = 'applications' and x.row_id = a.id and x.before->>'status' is distinct from x.after->>'status'
    where a.company = 'Kestrel AI' group by a.status`);
  return [r.status === "Team match" && ["OA Stage", "Phone screen", "Interview"].every((s) => r.past.includes(s)), JSON.stringify(r)];
});
await check("swe: rounds, LeetCode, mocks, two bases and tailored versions linked to jobs", async () => {
  const r = await as9i("swe", `select (select count(*)::int from public.interview_events where time_zone = 'Europe/London') as london,
    (select count(*)::int from public.callbacks where kind = 'OA' and application_id is not null) as oas,
    (select count(*)::int from public.callback_updates where parent_id is not null) as replies,
    (select count(*)::int from public.leetcode_log where deleted_at is null) as lc,
    (select count(*)::int from public.notes where kind in ('sysdesign', 'aiassisted')) as mocks,
    (select count(*)::int from public.resume_templates where deleted_at is null) as bases,
    (select count(*)::int from public.resume_bullets) as bullets,
    (select count(*)::int from public.opportunity_documents d join public.document_versions v on v.id = d.version_id where v.label like 'Tailored:%' and d.use = 'submitted') as tailored,
    (select count(*)::int from public.job_attachments) as attachments`);
  return [r.london === 2 && r.oas === 4 && r.replies === 1 && r.lc === 17 && r.mocks === 3 && r.bases === 2 && r.bullets === 3 && r.tailored === 2 && r.attachments === 3, JSON.stringify(r)];
});
await check("swe: archived and removed rows of every kind are kept, out of the live lists", async () => {
  const r = await as9i("swe", `select (select count(*)::int from public.applications where deleted_at is not null) as apps,
    (select count(*)::int from public.application_reminders where deleted_at is not null) as to_apply,
    (select count(*)::int from public.callbacks where deleted_at is not null) as callbacks,
    (select count(*)::int from public.leetcode_log where deleted_at is not null) as lc,
    (select count(*)::int from public.contacts where archived_at is not null and deleted_at is null) as archived_contacts,
    (select count(*)::int from public.contacts where deleted_at is not null) as removed_contacts,
    (select count(*)::int from public.documents where archived_at is not null and deleted_at is null) as archived_docs,
    (select count(*)::int from public.documents where deleted_at is not null) as removed_docs,
    (select count(*)::int from public.prep_activity_types where archived_at is not null) as archived_types,
    (select count(*)::int from public.opportunities_v1 where organization in ('Nimbus Media', 'Juniper Learning')) as listed`);
  return [Object.entries(r).every(([k, n]) => (k === "listed" ? n === 0 : n === 1)), JSON.stringify(r)];
});

// Read as loadDuplicateCandidates reads them: live applications, and to-apply rows not on a live one.
const dupeCandidates = async (name) => (await as(personaId[name], (tx) => tx.query(`
  select company, position, posting_url as link from public.applications where deleted_at is null
  union all
  select r.company, r.position, r.posting_url from public.application_reminders r
  where r.deleted_at is null and not exists (select 1 from public.applications a where a.id = r.application_id and a.deleted_at is null)`))).rows;
await check("dupes: the posting is flagged by link against the imported and extension copies, by name against the typed one", async () => {
  const rows = await dupeCandidates("dupes");
  const byLink = rows.filter((r) => comparableLink(r.link) === comparableLink(DUPE_LINK)).length;
  const byName = rows.filter((r) => comparableName(r.company) === "summit outdoor co" && comparableName(r.position) === "store operations manager").length;
  const raw = new Set(rows.filter((r) => comparableLink(r.link) === comparableLink(DUPE_LINK)).map((r) => r.link)).size;
  return [byLink === 2 && raw === 2 && byName === 2, JSON.stringify({ byLink, raw, byName })];
});
await check("dupes: the Bluebird job with another query string is not flagged against the imported one", async () => {
  const rows = (await dupeCandidates("dupes")).filter((r) => r.company === "Bluebird Bakery Group");
  return [rows.length === 2 && comparableLink(rows[0].link) !== comparableLink(rows[1].link), JSON.stringify(rows.map((r) => r.link))];
});
await check("other: its own copy of the posting isn't among dupes' candidates, and dupes' aren't among its", async () => {
  const dupes = (await dupeCandidates("dupes")).filter((r) => comparableLink(r.link) === comparableLink(DUPE_LINK)).length;
  const other = (await dupeCandidates("other")).filter((r) => comparableLink(r.link) === comparableLink(DUPE_LINK)).length;
  return [dupes === 2 && other === 1, JSON.stringify({ dupes, other })];
});
await check("other: Contacts and Preparation are on and empty; its New York interview is stored in New York time", async () => {
  const r = await as9i("other", `select (select count(*)::int from public.contacts) + (select count(*)::int from public.prep_entries) + (select count(*)::int from public.prep_activity_types) as rows,
    (select not archived_tabs && array['prep', 'contacts'] from public.settings) as on, (select timezone from public.settings) as tz,
    (select count(*)::int from public.interview_events where time_zone = 'America/New_York') as ny`);
  return [r.rows === 0 && r.on && r.tz === "Europe/London" && r.ny === 1, JSON.stringify(r)];
});
await check("noai: AI is off for noai and only noai, and its inbox scan is off", async () => {
  const r = await one(null, "select array_agg(user_id order by user_id) filter (where not ai_enabled) as off from public.account_access");
  const scan = await as9i("noai", "select enabled, opted_in_at from public.inbox_scan");
  return [JSON.stringify(r.off) === JSON.stringify([personaId.noai]) && !scan.enabled && scan.opted_in_at === null, JSON.stringify({ ...r, scan })];
});
await check("dupes: its Career setup left out Contacts and Documents", async () => {
  const r = await as9i("dupes", "select archived_tabs @> array['contacts', 'resume'] and not archived_tabs && array['applications', 'callbacks', 'prep'] as ok from public.settings");
  return [r.ok];
});

await check("swe: Undo takes back the last status change, through the actions log", async () => {
  const last = await as9i("swe", `select x.id from public.actions x join public.applications a on a.id = x.row_id
    where x.table_name = 'applications' and a.company = 'Sparrow Payments' and x.after->>'status' = 'On hold'`);
  const r = await as9i("swe", "select public.undo_action($1) as r", [last.id]);
  const now = await as9i("swe", "select status from public.applications where company = 'Sparrow Payments'");
  return [r.r.status === "done" && now.status === "Phone screen", JSON.stringify({ undo: r.r.status, now: now.status })];
});

await check("a persona reset refuses the owner's id and deletes nothing", async () => {
  const before = await rowsOf(OWNER);
  const refused = await resetPersonaAccount(resetDb, OWNER).then(() => false, () => true);
  return [refused && (await rowsOf(OWNER)) === before];
});
await check("a persona reset takes that persona's rows, files and account, and nothing else", async () => {
  const others = Object.fromEntries(await Promise.all(Object.entries(personaId).filter(([n]) => n !== "swe").map(async ([n, id]) => [n, await fingerprint(id)])));
  const ownerNow = await fingerprint(OWNER);
  const gone = await resetPersonaAccount(resetDb, personaId.swe);
  const left = await rowsOf(personaId.swe);
  const files = (await db.query("select count(*)::int as n from storage.objects where name like $1", [`${personaId.swe}/%`])).rows[0].n;
  const user = (await db.query("select count(*)::int as n from auth.users where id = $1", [personaId.swe])).rows[0].n;
  const changed = [...sameAs(ownerNow, await fingerprint(OWNER))];
  for (const [n, fp] of Object.entries(others)) changed.push(...sameAs(fp, await fingerprint(personaId[n])).map((t) => `${n}.${t}`));
  return [gone.rows > 100 && gone.files > 0 && left === 0 && files === 0 && user === 0 && changed.length === 0, JSON.stringify({ gone, left, files, user, changed })];
});
await check("a reset persona signs up again and reseeds the same", async () => {
  const calls = await seedPersona(PERSONAS.find((p) => p.name === "swe"));
  return [calls.log_leetcode === 18 && (await count("swe", "public.opportunities_v1")) === 15];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
