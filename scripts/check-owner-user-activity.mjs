// Checks 20261227120000_owner_user_activity on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-owner-user-activity.mjs
//
// Two beta users with entries across several trackers, some soft-deleted, one with a private
// (encrypted) journal entry. A beta user is refused, even asking about themselves; the owner
// gets one user's counts and latest dates and nothing of the other's, soft-deleted rows don't
// count, and no column of the result holds text anyone wrote. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const A = "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a";
const B = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
await applyMigrations(db);
await db.query("insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')", [A, B]);

const su = (sql, params = []) => db.query(sql, params);
const at = (d) => `${d}T12:00:00Z`;
const weight = (u, d, deleted = false) => su(
  "insert into public.weights (user_id, logical_date, weight_lb, created_at, deleted_at) values ($1, $2, 170, $3, $4)", [u, d, at(d), deleted ? at(d) : null]);
const note = (u, kind, d, body = "secret words", deleted = false) => su(
  "insert into public.notes (user_id, kind, logical_date, body, created_at, deleted_at) values ($1, $2, $3, $4, $5, $6)", [u, kind, d, body, at(d), deleted ? at(d) : null]);
const set = (u, d, started, exercise) => su(
  "insert into public.workout_log (user_id, workout_name, started, logical_date, exercise, created_at) values ($1, 'Push', $2, $3, $4, $5)", [u, started, d, exercise, at(d)]);

await weight(A, "2026-12-01");
await weight(A, "2026-12-03");
await weight(A, "2026-12-20", true);
await note(A, "personal", "2026-12-10");
await note(A, "journal", "2026-12-22", "talos-private:v1:sym:" + "x".repeat(40));
await note(A, "personal", "2026-12-24", "secret deleted", true);
await note(A, "sysdesign", "2026-12-05");
await set(A, "2026-12-02", "2026-12-02 07:00", "Bench");
await set(A, "2026-12-02", "2026-12-02 07:00", "Press");
await set(A, "2026-12-04", "2026-12-04 07:00", "Bench");
const season = (await su("insert into public.seasons (user_id, name, position, created_at) values ($1, 'Winter', 0, $2) returning id", [A, at("2026-12-01")])).rows[0].id;
await su("insert into public.season_notes (user_id, season_id, body, position, created_at, deleted_at) values ($1, $2, 'update', 0, $3, $3)", [A, season, at("2026-12-15")]);
await weight(B, "2026-12-25");
await weight(B, "2026-12-26");
await note(B, "personal", "2026-12-26");

async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return tx.query(sql, params);
  });
}
const fails = (sub, sql, params) => as(sub, sql, params).then(() => null, (e) => e.code ?? e.message);
const activity = async (user) => {
  const res = await as(OWNER, "select * from public.owner_user_activity($1)", [user]);
  return { rows: res.rows, fields: res.fields };
};
const byTracker = (rows) => Object.fromEntries(rows.map((r) => [r.tracker, { n: Number(r.entries), last: r.last_at.toISOString().slice(0, 10) }]));

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("a beta user is refused, asking about someone else", async () => {
  const code = await fails(A, "select * from public.owner_user_activity($1)", [B]);
  return [code === "42501", code];
});
await check("a beta user is refused, asking about themselves or everyone", async () => {
  const self = await fails(A, "select * from public.owner_user_activity($1)", [A]);
  const all = await fails(A, "select * from public.owner_user_activity()");
  return [self === "42501" && all === "42501", `${self} ${all}`];
});
await check("anon can't call it", async () => {
  const r = (await su("select has_function_privilege('anon', 'public.owner_user_activity(uuid)', 'execute') as anon")).rows[0];
  return [r.anon === false, JSON.stringify(r)];
});

const a = await activity(A);
const t = byTracker(a.rows);
await check("the owner gets only that user's rows", async () => [a.rows.length > 0 && a.rows.every((r) => r.user_id === A), JSON.stringify(a.rows)]);
await check("soft-deleted weights don't count, and the latest is the live one", async () => [t.weight?.n === 2 && t.weight.last === "2026-12-03", JSON.stringify(t.weight)]);
await check("journals count every journal kind, the encrypted one too, but not the deleted one", async () => [t.journals?.n === 2 && t.journals.last === "2026-12-22", JSON.stringify(t.journals)]);
await check("mock summaries are a tracker of their own, not journals", async () => [t.sysdesign?.n === 1, JSON.stringify(t.sysdesign)]);
await check("lifts count workouts, not sets", async () => [t.lifts?.n === 2 && t.lifts.last === "2026-12-04", JSON.stringify(t.lifts)]);
await check("a Season counts; a deleted update leaves no Season updates row", async () => [t.seasons?.n === 1 && !t.season_updates, JSON.stringify(t)]);
await check("trackers with nothing live aren't listed", async () => [!t.nutrition && !t.runs && Object.keys(t).length === 5, Object.keys(t).join(",")]);
await check("the other user's entries aren't in it", async () => [t.weight.last !== "2026-12-26" && t.journals.last !== "2026-12-26"]);
await check("no column of the result is text anyone wrote", async () => {
  const names = a.fields.map((f) => f.name).join(",");
  const values = JSON.stringify(a.rows);
  return [names === "user_id,tracker,entries,last_at" && !values.includes("secret") && !values.includes("talos-private"), names];
});
await check("with no user it lists every account, each under its own id", async () => {
  const all = await activity(null);
  const b = byTracker(all.rows.filter((r) => r.user_id === B));
  return [b.weight?.n === 2 && b.journals?.n === 1 && all.rows.filter((r) => r.user_id === A).length === a.rows.length, JSON.stringify(b)];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
