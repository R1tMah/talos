// Checks 20261222120000_beta_candidate_entries and 20261222120100_beta_feedback_split on a local
// copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-beta-feedback-split.mjs
//
// Candidates shaped like the real ones (Bruce ~11 notes with \n\n and \n\n\n gaps and trailing
// spaces, dad 5, mom 7, one with nothing, one deleted) exist before the split; after it each
// chunk is one approximate-dated entry, in blob order, and the blobs are unchanged. The entry
// RPCs work for the owner, and RLS and the RPCs refuse anyone else. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const SPLIT = "20261222120100_beta_feedback_split.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const bruceNotes = Array.from({ length: 11 }, (_, i) => `Bruce note ${i + 1}: line one   \nline two `);
const bruce = bruceNotes.map((n, i) => (i === 0 ? n : (i % 3 === 0 ? "\n\n\n" : "\n\n") + n)).join("") + "\n\n";
const dad = Array.from({ length: 5 }, (_, i) => `Dad ${i + 1}`).join("\n\n");
const mom = Array.from({ length: 7 }, (_, i) => `Mom ${i + 1}  `).join(" \n \n");

const db = await openLocalDb();
await applyMigrations(db, { to: SPLIT });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
await db.query("select public.provision_user($1)", [FRIEND]);
await db.query("update public.settings set timezone = 'America/Los_Angeles' where user_id = $1", [OWNER]);

const seed = async (name, feedback, updates = "", deleted = false) =>
  (await db.query(
    `insert into public.beta_candidates (user_id, name, feedback, updates, updated_at, deleted_at)
     values ($1, $2, $3, $4, '2026-12-18T06:30:00Z', $5) returning id`,
    [OWNER, name, feedback, updates, deleted ? new Date().toISOString() : null],
  )).rows[0].id;
const ids = {
  bruce: await seed("Bruce", bruce),
  dad: await seed("Dad", dad, "Installed it\n\nTurned on push"),
  mom: await seed("Mom", mom),
  empty: await seed("Empty", ""),
  gone: await seed("Gone", "a\n\nb", "", true),
};
const before = (await db.query("select id, feedback, updates from public.beta_candidates order by id")).rows;

await applyMigrations(db, { from: SPLIT });

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const entries = async (id, kind) =>
  (await db.query(
    "select body, noted_on::text, date_approx from public.beta_candidate_entries where candidate_id = $1 and kind = $2 and deleted_at is null order by noted_on desc, created_at asc",
    [id, kind],
  )).rows;

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("Bruce's blob becomes 11 entries, in blob order, trailing spaces gone", async () => {
  const rows = await entries(ids.bruce, "feedback");
  const want = bruceNotes.map((n) => n.replace(/[ \t]+(\n|$)/g, "$1").trim());
  return [JSON.stringify(rows.map((r) => r.body)) === JSON.stringify(want), JSON.stringify(rows.map((r) => r.body))];
});
await check("Dad's 5 feedback and 2 updates", async () => {
  const f = await entries(ids.dad, "feedback");
  const u = await entries(ids.dad, "update");
  return [f.length === 5 && f[4].body === "Dad 5" && u.map((r) => r.body).join("|") === "Installed it|Turned on push", JSON.stringify({ f, u })];
});
await check("Mom's 7, split on blank lines that hold spaces", async () => {
  const rows = await entries(ids.mom, "feedback");
  return [rows.length === 7 && rows.every((r, i) => r.body === `Mom ${i + 1}`), JSON.stringify(rows)];
});
await check("every split entry is dated the last edit's day in the owner's timezone, marked approximate", async () => {
  const rows = (await db.query("select distinct noted_on::text as d, date_approx from public.beta_candidate_entries")).rows;
  return [rows.length === 1 && rows[0].d === "2026-12-17" && rows[0].date_approx === true, JSON.stringify(rows)];
});
await check("an empty blob and a deleted candidate get no entries", async () => {
  const n = (await db.query("select count(*)::int as n from public.beta_candidate_entries where candidate_id = any($1)", [[ids.empty, ids.gone]])).rows[0].n;
  return [n === 0, String(n)];
});
await check("the old blobs are left exactly as they were", async () => {
  const after = (await db.query("select id, feedback, updates from public.beta_candidates order by id")).rows;
  return [JSON.stringify(after) === JSON.stringify(before)];
});

await check("the owner adds a dated entry and it defaults to today when no date is given", async () => {
  const [{ r }] = await as(OWNER, "select public.add_beta_candidate_entry($1, 'feedback', '  Said hi  ', '2026-12-20') as r", [ids.dad]);
  const [{ r: r2 }] = await as(OWNER, "select public.add_beta_candidate_entry($1, 'update', 'Checked in') as r", [ids.dad]);
  const today = (await db.query("select public.user_today($1)::text as d", [OWNER])).rows[0].d;
  return [r.status === "saved" && r.row.body === "Said hi" && r.row.noted_on === "2026-12-20" && r2.row.noted_on === today, JSON.stringify({ r, r2 })];
});
await check("add refuses a status kind and an empty body", async () => {
  const [{ a }] = await as(OWNER, "select public.add_beta_candidate_entry($1, 'status', 'x') as a", [ids.dad]);
  const [{ b }] = await as(OWNER, "select public.add_beta_candidate_entry($1, 'feedback', ' \n ') as b", [ids.dad]);
  return [a.status === "invalid" && b.status === "invalid", JSON.stringify({ a, b })];
});
await check("editing an entry sets the date and clears date_approx", async () => {
  const id = (await db.query("select id from public.beta_candidate_entries where candidate_id = $1 and kind = 'feedback' order by created_at limit 1", [ids.bruce])).rows[0].id;
  const [{ r }] = await as(OWNER, "select public.update_beta_candidate_entry($1, 'Edited', '2026-12-10') as r", [id]);
  return [r.status === "saved" && r.row.noted_on === "2026-12-10" && r.row.date_approx === false, JSON.stringify(r)];
});
await check("removing an entry soft-deletes it", async () => {
  const id = (await db.query("select id from public.beta_candidate_entries where candidate_id = $1 order by created_at limit 1", [ids.mom])).rows[0].id;
  const [{ r }] = await as(OWNER, "select public.remove_beta_candidate_entry($1) as r", [id]);
  const row = (await db.query("select deleted_at from public.beta_candidate_entries where id = $1", [id])).rows[0];
  return [r.status === "saved" && row.deleted_at !== null, JSON.stringify(r)];
});
await check("a status change stamps status_changed_at and logs a status entry; the same status logs nothing", async () => {
  const [{ r }] = await as(OWNER, "select public.set_beta_candidate_status($1, 'invited') as r", [ids.empty]);
  const [{ r2 }] = await as(OWNER, "select public.set_beta_candidate_status($1, 'invited') as r2", [ids.empty]);
  const rows = await entries(ids.empty, "status");
  return [r.status === "saved" && r.row.status_changed_at && r2.status === "saved" && rows.length === 1 && rows[0].body === "Candidate → Invited", JSON.stringify({ r, rows })];
});
await check("linking an account stores the email lowercased, and blank unlinks", async () => {
  const [{ r }] = await as(OWNER, "select public.set_beta_candidate_account($1, '  Dad@Example.com ') as r", [ids.dad]);
  const [{ bad }] = await as(OWNER, "select public.set_beta_candidate_account($1, 'nope') as bad", [ids.dad]);
  const [{ r2 }] = await as(OWNER, "select public.set_beta_candidate_account($1, '') as r2", [ids.mom]);
  return [r.row.account_email === "dad@example.com" && bad.status === "invalid" && r2.row.account_email === null, JSON.stringify({ r, bad, r2 })];
});

await check("another user reads no entries", async () => {
  const rows = await as(FRIEND, "select count(*)::int as n from public.beta_candidate_entries");
  return [rows[0].n === 0, JSON.stringify(rows)];
});
await check("another user can't insert an entry directly", async () => {
  const err = await as(FRIEND, "insert into public.beta_candidate_entries (candidate_id, kind, body) values ($1, 'feedback', 'x')", [ids.dad]).then(() => null, (e) => e.code);
  return [err === "42501", String(err)];
});
await check("every RPC refuses another user", async () => {
  const id = (await db.query("select id from public.beta_candidate_entries limit 1")).rows[0].id;
  const outs = [
    ...(await as(FRIEND, "select public.add_beta_candidate_entry($1, 'feedback', 'x') as r", [ids.dad])),
    ...(await as(FRIEND, "select public.update_beta_candidate_entry($1, 'x', '2026-12-01') as r", [id])),
    ...(await as(FRIEND, "select public.remove_beta_candidate_entry($1) as r", [id])),
    ...(await as(FRIEND, "select public.set_beta_candidate_status($1, 'active') as r", [ids.dad])),
    ...(await as(FRIEND, "select public.set_beta_candidate_account($1, 'a@b.co') as r", [ids.dad])),
  ].map((x) => x.r.status);
  return [outs.every((s) => s === "refused"), JSON.stringify(outs)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
