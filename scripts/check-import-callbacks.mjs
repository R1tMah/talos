// Runs the callbacks import (npm run import-callbacks) on a local copy of the schema: no
// production access.
//
//   PGLITE_DIR=/path/outside/repo node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-import-callbacks.mjs [cycle.json]
//
// With made-up rounds: every round, debrief and update lands byte for byte, as the user, with
// one actions row per write; a round at a company with one live application isn't left linked
// to it; a second run writes nothing; a run that stops part way is finished by the next; a
// round edited in the app is left alone; another user's identical round doesn't count; and
// Undo takes a round back. Given a cycle file (the owner's, kept outside the repo), it also
// imports that into a fresh copy and checks the same, printing only counts. Exits 1 if any
// check fails.

import { readFileSync } from "node:fs";
import { applyCallbackImport } from "./callbacks/applyCallbackImport.mjs";
import { existingRounds } from "./callbacks/existingRounds.mjs";
import { parseCallbackFile } from "./callbacks/parseCallbackFile.mjs";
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
  const existing = async (sub) =>
    existingRounds(
      await as(sub, "select id, company, kind, logical_date::text, debrief, deleted_at from public.callbacks"),
      await as(sub, "select callback_id, parent_id, body, created_at::text, deleted_at from public.callback_updates"),
    );
  const run = async (sub, rounds, call = rpc(sub)) => {
    const plan = planCallbackImport(rounds, await existing(sub));
    return { plan, saved: await applyCallbackImport(plan, call) };
  };
  const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
  const actions = async () => (await one(OWNER, "select count(*)::int as n from public.actions")).n;
  // What the user's account holds, per round, in the shape the file gives it.
  const held = async (sub) => {
    const rows = await as(sub, `
      select c.company, c.kind, c.logical_date::text as date, c.score, c.outcome, c.debrief, c.application_id, c.user_id,
             coalesce((select jsonb_agg(u.body order by u.created_at) from public.callback_updates u
                       where u.callback_id = c.id and u.deleted_at is null and u.parent_id is null), '[]') as notes
      from public.callbacks c where c.deleted_at is null order by c.logical_date, c.company`);
    return rows;
  };
  return { db, as, rpc, run, one, actions, held };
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

const matches = (rounds, rows) =>
  rows.length === rounds.length &&
  rounds.every((r) =>
    rows.some((h) =>
      h.company === r.company.trim() && h.kind === r.kind && h.date === r.date && h.score === r.score && h.outcome === r.outcome
      && (h.debrief ?? "") === r.debrief && JSON.stringify(h.notes) === JSON.stringify(r.notes)));

// ---- Made-up rounds -----------------------------------------------------------------------
const ROUNDS = parseCallbackFile({
  cycle: "2024-25",
  callbacks: [
    { company: "Acme", kind: "OA", date: "2024-09-03", score: "600/600", outcome: "Passed", debrief: "Two “easy” ones,\nthen a graph 🙃  ", notes: [] },
    { company: "Globex", kind: "Recruiter", date: "2024-10-01", debrief: "Short call.", notes: ["Moved on ✅", "Second line\n  indented"] },
    { company: "Initech", kind: "Interview", date: "2025-02-14", date_approx: true, outcome: "Offer", debrief: "", notes: ["Offer came by email"] },
    { company: "Hooli", kind: "Interview", date: "2025-06-30", debrief: "Last day of the cycle.", notes: ["a", "b", "c"] },
  ],
});
const NOTES = ROUNDS.reduce((t, r) => t + r.notes.length, 0);

{
  const t = await fresh();
  // This cycle's application at Acme: log_callback would link last cycle's Acme OA to it.
  await t.one(OWNER, "select public.add_job('Acme', 'SWE Intern', '', null, '2026-08-01', true) as r");
  // The friend has the very same Globex round; it isn't the owner's, so it mustn't count.
  await t.rpc(FRIEND)("log_callback", { p_date: "2024-10-01", p_company: "Globex", p_kind: "Recruiter" });

  let first;
  const before = await t.actions();
  await check("an import adds every round with its debrief and updates, byte for byte, as the user", async () => {
    first = await t.run(OWNER, ROUNDS);
    const rows = await t.held(OWNER);
    return [
      matches(ROUNDS, rows) && rows.every((h) => h.user_id === OWNER) && first.plan.every((s) => s.type === "add"),
      JSON.stringify({ saved: first.saved, rows }),
    ];
  });

  await check("one actions row per callback and per update (plus the unlink's two)", async () => {
    const n = (await t.actions()) - before;
    return [n === ROUNDS.length + NOTES + 2 && first.saved.unlinked === 1, `${n} actions, saved ${JSON.stringify(first.saved)}`];
  });

  await check("a round at a company with one live application is left unlinked", async () => {
    const rows = await t.held(OWNER);
    return [rows.every((h) => h.application_id === null), JSON.stringify(rows.map((h) => [h.company, h.application_id]))];
  });

  await check("a second run plans nothing but skips, and writes nothing", async () => {
    const n0 = await t.actions();
    const again = await t.run(OWNER, ROUNDS);
    return [again.plan.every((s) => s.type === "skip") && (await t.actions()) === n0, JSON.stringify(again.plan.map((s) => s.type))];
  });

  await check("the friend's account still has only its own round", async () => {
    const rows = await t.held(FRIEND);
    return [rows.length === 1 && rows[0].company === "Globex" && rows[0].debrief === null, JSON.stringify(rows)];
  });

  await check("a round whose debrief was edited in the app is left alone", async () => {
    const id = (await t.one(OWNER, "select id from public.callbacks where company = 'Globex' and deleted_at is null")).id;
    await t.rpc(OWNER)("set_debrief", { p_id: id, p_debrief: "Rewritten in the app." });
    const n0 = await t.actions();
    const again = await t.run(OWNER, ROUNDS);
    const after = await t.one(OWNER, "select debrief from public.callbacks where id = $1", [id]);
    return [
      again.plan.find((s) => s.round.company === "Globex").type === "differs" && after.debrief === "Rewritten in the app." && (await t.actions()) === n0,
      JSON.stringify(again.plan.map((s) => s.type)),
    ];
  });

  await check("Undo of a round's log takes the round back", async () => {
    const a = await t.one(OWNER, `select a.id from public.actions a join public.callbacks c on c.id = a.row_id
      where a.table_name = 'callbacks' and a.before is null and c.company = 'Hooli'`);
    const u = await t.one(OWNER, "select public.undo_action($1) as u", [a.id]);
    const live = await t.one(OWNER, "select count(*)::int as n from public.callbacks where company = 'Hooli' and deleted_at is null");
    return [u.u.status === "done" && live.n === 0, JSON.stringify(u.u)];
  });
}

{
  const t = await fresh();
  await check("a run that stops part way says what it saved, and the next run finishes it exactly", async () => {
    let calls = 0;
    const flaky = async (name, args) => {
      if (++calls === 6) throw new Error("connection lost");
      return t.rpc(OWNER)(name, args);
    };
    const stopped = await t.run(OWNER, ROUNDS, flaky).then(() => null, (e) => e);
    const mid = await t.held(OWNER);
    const n0 = await t.actions();
    const rest = await t.run(OWNER, ROUNDS);
    const rows = await t.held(OWNER);
    const added = (await t.actions()) - n0;
    const types = rest.plan.map((s) => s.type).join(",");
    return [
      stopped && /connection lost/.test(stopped.message) && stopped.saved.rounds === 3 && stopped.saved.notes === 2 && mid.length === 3
        && types === "skip,skip,finish,add" && matches(ROUNDS, rows) && added === 1 + 1 + 3,
      JSON.stringify({ saved: stopped?.saved, types, added }),
    ];
  });
}

// ---- A real cycle file, when given ---------------------------------------------------------
const file = process.argv[2];
if (file) {
  const rounds = parseCallbackFile(JSON.parse(readFileSync(file, "utf8")));
  const notes = rounds.reduce((t, r) => t + r.notes.length, 0);
  const t = await fresh();
  await check(`${file}: all ${rounds.length} rounds, their debriefs and ${notes} updates land exactly and unlinked, one action each (two per unlink)`, async () => {
    const n0 = await t.actions();
    const { saved } = await t.run(OWNER, rounds);
    const rows = await t.held(OWNER);
    const n = (await t.actions()) - n0;
    return [matches(rounds, rows) && rows.every((h) => h.application_id === null) && saved.rounds === rounds.length
      && saved.notes === notes && n === rounds.length + notes + 2 * saved.unlinked,
      `saved ${JSON.stringify(saved)}, ${n} actions, ${rows.length} live callbacks, ${rows.filter((h) => h.debrief).length} with a debrief`];
  });
  await check(`${file}: a second run adds nothing`, async () => {
    const n0 = await t.actions();
    const again = await t.run(OWNER, rounds);
    return [again.plan.every((s) => s.type === "skip") && (await t.actions()) === n0, `${again.plan.filter((s) => s.type === "skip").length} skipped`];
  });
}

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${r.detail && (!r.ok || r.id.includes(":")) ? `\n     ${r.detail}` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
