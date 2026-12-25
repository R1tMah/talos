// Runs the past-cycle import (npm run import-callbacks) on a local copy of the schema: no
// production access.
//
//   PGLITE_DIR=/path/outside/repo node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-import-callbacks.mjs [cycle.json]
//
// With a made-up cycle: every application lands as the user with one actions row each, repeats
// included, and this cycle's application at the same company and position is left alone; every
// round, debrief and update lands byte for byte, linked to the application it names or unlinked
// when it names none; a second run writes nothing; a run that stops part way (among the
// applications, or between a round and its link) is finished exactly by the next; a round
// edited in the app is left alone; another user's identical round doesn't count; and Undo takes
// a round back. Given a cycle file (the owner's, kept outside the repo), it also imports that
// into a fresh copy and checks the same, printing only counts. Exits 1 if any check fails.

import { readFileSync } from "node:fs";
import { applyApplicationImport } from "./callbacks/applyApplicationImport.mjs";
import { applyCallbackImport } from "./callbacks/applyCallbackImport.mjs";
import { existingRounds } from "./callbacks/existingRounds.mjs";
import { parseCallbackFile } from "./callbacks/parseCallbackFile.mjs";
import { planApplicationImport } from "./callbacks/planApplicationImport.mjs";
import { planCallbackImport } from "./callbacks/planCallbackImport.mjs";
import { localDb } from "./db-local/localDb.mjs";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

async function fresh() {
  const db = await localDb();
  await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
  const as = (sub, sql, params = []) =>
    db.transaction(async (tx) => {
      await tx.query("set local role authenticated");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
      return (await tx.query(sql, params)).rows;
    });
  const rpc = (sub) => async (name, args) => {
    const keys = Object.keys(args);
    const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    return (await as(sub, sql, keys.map((k) => args[k])))[0].r;
  };
  const run = async (sub, file, call = rpc(sub)) => {
    const appPlan = planApplicationImport(file.applications,
      await as(sub, "select id::text, company, position, applied_date::text, created_at::text from public.applications where deleted_at is null"));
    const plan = planCallbackImport(file.rounds, existingRounds(
      await as(sub, "select id, company, kind, logical_date::text, debrief, application_id, deleted_at from public.callbacks"),
      await as(sub, "select callback_id, parent_id, body, created_at::text, deleted_at from public.callback_updates"),
    ), appPlan.ids);
    let apps;
    try {
      apps = await applyApplicationImport(appPlan, call);
    } catch (e) {
      throw Object.assign(e, { saved: { applications: e.saved.applications, rounds: 0, notes: 0 } });
    }
    try {
      return { appPlan, plan, apps, saved: await applyCallbackImport(plan, call, () => {}, apps.ids) };
    } catch (e) {
      throw Object.assign(e, { saved: { applications: apps.saved, ...e.saved } });
    }
  };
  const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
  const actions = async () => (await one(OWNER, "select count(*)::int as n from public.actions")).n;
  // What the account holds, in the shape the file gives it.
  const rounds = (sub) => as(sub, `
    select c.company, c.kind, c.logical_date::text as date, c.score, c.outcome, c.debrief, c.application_id::text, c.user_id,
           coalesce((select jsonb_agg(u.body order by u.created_at) from public.callback_updates u
                     where u.callback_id = c.id and u.deleted_at is null and u.parent_id is null), '[]') as notes
    from public.callbacks c where c.deleted_at is null order by c.logical_date, c.company`);
  const apps = (sub) => as(sub, `select id::text, company, position, applied_date::text, status, resume_name, user_id
    from public.applications where deleted_at is null and applied_date < '2026-07-01' order by created_at, id`);
  return { db, as, rpc, run, one, actions, rounds, apps };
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

const roundsMatch = (file, rows) =>
  rows.length === file.length &&
  file.every((r) =>
    rows.some((h) =>
      h.company === r.company.trim() && h.kind === r.kind && h.date === r.date && h.score === r.score && h.outcome === r.outcome
      && (h.debrief ?? "") === r.debrief && JSON.stringify(h.notes) === JSON.stringify(r.notes)));
// Each file application is one of the account's rows, repeats each their own row; returns key → id.
async function appsMatch(t, file, rows) {
  const left = [...rows];
  const ids = new Map();
  for (const a of file) {
    const status = (await t.one(OWNER, "select public.application_status_name($1) as s", [a.status])).s;
    const i = left.findIndex((h) => h.company === a.company && h.position === a.position && h.applied_date === a.applied_date
      && h.status === status && h.resume_name === a.resume_name && h.user_id === OWNER);
    if (i === -1) return null;
    ids.set(a.key, left.splice(i, 1)[0].id);
  }
  return left.length === 0 ? ids : null;
}
// Every round naming an application is linked to that row; every other one is unlinked.
const linksMatch = (file, rows, ids) =>
  file.every((r) => rows.find((h) => h.company === r.company.trim() && h.date === r.date)?.application_id === (r.application ? ids.get(r.application) : null));

// ---- A made-up cycle ----------------------------------------------------------------------
const FILE = parseCallbackFile({
  cycle: "2024-25",
  applications: [
    { key: "a1", company: "Acme", position: "SWE Intern", applied_date: "2024-09-01", status: "Applied", resume_name: "Resume A", pay: "$40/hr", found: "Board" },
    { key: "a2", company: "Acme", position: "SWE Intern", applied_date: "2024-09-01", status: "OA Stage", resume_name: "Resume A" },
    { key: "a3", company: "Globex", position: "", applied_date: "2024-10-01", status: "Rejected", resume_name: "Resume “B” ✅" },
    { key: "a4", company: "Initech", position: "Data Intern", applied_date: "2025-01-10", status: "Offer", resume_name: "Resume A" },
    { key: "a5", company: "Hooli", position: "PM Intern", applied_date: "2025-03-01", status: "Interview", resume_name: null },
  ],
  callbacks: [
    { company: "Acme", kind: "OA", date: "2024-09-20", score: "600/600", outcome: "Passed", debrief: "Two “easy” ones,\nthen a graph 🙃  ", notes: [], application: "a2" },
    { company: "Globex", kind: "Recruiter", date: "2024-10-15", debrief: "Short call.", notes: ["Moved on ✅", "Second line\n  indented"], application: "a3" },
    { company: "Initech", kind: "Interview", date: "2025-02-14", date_approx: true, outcome: "Offer", debrief: "", notes: ["Offer came by email"], application: "a4" },
    { company: "Umbrella", kind: "Interview", date: "2025-06-30", debrief: "Last day of the cycle.", notes: ["a", "b", "c"] },
  ],
});
const NOTES = FILE.rounds.reduce((t, r) => t + r.notes.length, 0);
// The writes a first run makes besides the rows themselves: link_interview_event logs the event
// it creates, and the callback when its application_id changes. Acme and Umbrella change (Acme has
// three applications so log_callback links none; Umbrella is linked to this cycle's and
// unlinked); Globex and Initech already have their one application.
const LINK_ACTIONS = 2 + 1 + 1 + 2;

async function thisCycle(t) {
  // This cycle's applications: Acme for the same position (not last year's), and Umbrella, which
  // log_callback would link last year's Umbrella round to.
  await t.one(OWNER, "select public.add_job('Acme', 'SWE Intern', '', null, '2026-08-01', true) as r");
  await t.one(OWNER, "select public.add_job('Umbrella', 'Analyst', '', null, '2026-08-02', true) as r");
  return t.one(OWNER, "select jsonb_agg(to_jsonb(a) order by a.company) as j from public.applications a where applied_date >= '2026-07-01'");
}

{
  const t = await fresh();
  const current = await thisCycle(t);
  // The friend has the very same Globex round; it isn't the owner's, so it mustn't count.
  await t.rpc(FRIEND)("log_callback", { p_date: "2024-10-15", p_company: "Globex", p_kind: "Recruiter" });

  let first;
  let ids;
  const before = await t.actions();
  await check("an import adds every application, repeats as their own rows, as the user", async () => {
    first = await t.run(OWNER, FILE);
    ids = await appsMatch(t, FILE.applications, await t.apps(OWNER));
    return [ids && first.apps.saved === 5 && first.appPlan.steps.every((s) => s.type === "add"), JSON.stringify({ saved: first.apps.saved, apps: await t.apps(OWNER) })];
  });

  await check("a blank position is saved as \"Not listed\"", async () => {
    const r = await t.one(OWNER, "select position from public.applications where company = 'Globex'");
    return [r.position === "Not listed", r.position];
  });

  await check("this cycle's applications, one at the same company and position, are untouched", async () => {
    const now = await t.one(OWNER, "select jsonb_agg(to_jsonb(a) order by a.company) as j from public.applications a where applied_date >= '2026-07-01'");
    return [JSON.stringify(now.j) === JSON.stringify(current.j), ""];
  });

  await check("every round with its debrief and updates, byte for byte, linked to the application it names", async () => {
    const rows = await t.rounds(OWNER);
    return [
      roundsMatch(FILE.rounds, rows) && rows.every((h) => h.user_id === OWNER) && ids && linksMatch(FILE.rounds, rows, ids)
        && first.saved.linked === 3 && first.saved.unlinked === 1,
      JSON.stringify({ saved: first.saved, rows }),
    ];
  });

  await check("one actions row per application, callback and update, plus the links'", async () => {
    const n = (await t.actions()) - before;
    return [n === FILE.applications.length + FILE.rounds.length + NOTES + LINK_ACTIONS, `${n} actions`];
  });

  await check("a second run plans nothing but skips, and writes nothing", async () => {
    const n0 = await t.actions();
    const again = await t.run(OWNER, FILE);
    return [
      again.appPlan.steps.every((s) => s.type === "skip") && again.plan.every((s) => s.type === "skip") && (await t.actions()) === n0,
      JSON.stringify(again.plan.map((s) => s.type)),
    ];
  });

  await check("the friend's account still has only its own round, and no applications", async () => {
    const rows = await t.rounds(FRIEND);
    return [rows.length === 1 && rows[0].company === "Globex" && rows[0].debrief === null && (await t.apps(FRIEND)).length === 0, JSON.stringify(rows)];
  });

  await check("a round whose debrief was edited in the app is left alone", async () => {
    const id = (await t.one(OWNER, "select id from public.callbacks where company = 'Globex' and deleted_at is null")).id;
    await t.rpc(OWNER)("set_debrief", { p_id: id, p_debrief: "Rewritten in the app." });
    const n0 = await t.actions();
    const again = await t.run(OWNER, FILE);
    const after = await t.one(OWNER, "select debrief from public.callbacks where id = $1", [id]);
    return [
      again.plan.find((s) => s.round.company === "Globex").type === "differs" && after.debrief === "Rewritten in the app." && (await t.actions()) === n0,
      JSON.stringify(again.plan.map((s) => s.type)),
    ];
  });

  await check("Undo of a round's log takes the round back", async () => {
    const a = await t.one(OWNER, `select a.id from public.actions a join public.callbacks c on c.id = a.row_id
      where a.table_name = 'callbacks' and a.before is null and c.company = 'Initech'`);
    const u = await t.one(OWNER, "select public.undo_action($1) as u", [a.id]);
    const live = await t.one(OWNER, "select count(*)::int as n from public.callbacks where company = 'Initech' and deleted_at is null");
    return [u.u.status === "done" && live.n === 0, JSON.stringify(u.u)];
  });
}

// Writes in order: applications a1..a5 (calls 1-5), then Acme's round (6) and its link (7),
// Globex's round (8), link (9) and two updates (10, 11), ...
for (const [where, failAt, expected] of [
  ["among the applications", 3, { applications: 2, rounds: 0 }],
  ["between a round and its link", 7, { applications: 5, rounds: 1 }],
]) {
  const t = await fresh();
  await thisCycle(t);
  await check(`a run that stops ${where} says what it saved, and the next run finishes it exactly`, async () => {
    let calls = 0;
    const flaky = async (name, args) => {
      if (++calls === failAt) throw new Error("connection lost");
      return t.rpc(OWNER)(name, args);
    };
    const stopped = await t.run(OWNER, FILE, flaky).then(() => null, (e) => e);
    await t.run(OWNER, FILE);
    const ids = await appsMatch(t, FILE.applications, await t.apps(OWNER));
    const rows = await t.rounds(OWNER);
    return [
      stopped && /connection lost/.test(stopped.message) && stopped.saved.applications === expected.applications && stopped.saved.rounds === expected.rounds
        && ids && roundsMatch(FILE.rounds, rows) && linksMatch(FILE.rounds, rows, ids),
      JSON.stringify({ saved: stopped?.saved, rows }),
    ];
  });
}

// ---- A real cycle file, when given ---------------------------------------------------------
const path = process.argv[2];
if (path) {
  const file = parseCallbackFile(JSON.parse(readFileSync(path, "utf8")));
  const notes = file.rounds.reduce((t, r) => t + r.notes.length, 0);
  const t = await fresh();
  await check(`${path}: all ${file.applications.length} applications, ${file.rounds.length} rounds with their debriefs and ${notes} updates land exactly, linked as named`, async () => {
    const n0 = await t.actions();
    const { apps, saved } = await t.run(OWNER, file);
    const ids = await appsMatch(t, file.applications, await t.apps(OWNER));
    const rows = await t.rounds(OWNER);
    const n = (await t.actions()) - n0;
    return [ids && apps.saved === file.applications.length && roundsMatch(file.rounds, rows) && linksMatch(file.rounds, rows, ids)
      && saved.rounds === file.rounds.length && saved.notes === notes,
      `saved ${apps.saved} applications, ${JSON.stringify(saved)}, ${n} actions, ${rows.length} live callbacks (${rows.filter((h) => h.application_id).length} linked)`];
  });
  await check(`${path}: a second run adds nothing`, async () => {
    const n0 = await t.actions();
    const again = await t.run(OWNER, file);
    return [again.appPlan.steps.every((s) => s.type === "skip") && again.plan.every((s) => s.type === "skip") && (await t.actions()) === n0,
      `${again.appPlan.steps.filter((s) => s.type === "skip").length} applications and ${again.plan.filter((s) => s.type === "skip").length} callbacks skipped`];
  });
}

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${r.detail && (!r.ok || r.id.includes(":")) ? `\n     ${r.detail}` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
