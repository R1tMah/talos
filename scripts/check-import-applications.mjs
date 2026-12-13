// Checks 20261213200000_import_applications on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-import-applications.mjs
//
// Undo of an applications write logged before the migration still works; an import inserts and
// logs each row, and one undo_actions over its ids takes it all back; a replace and its undo
// restore the row; a bad row refuses the whole call; a user's import never touches another
// user's rows; and how long 5,000 rows take to import and undo. Exits 1 if any
// check fails. tests/db/import_applications.sql checks the same once the migration is applied.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261213200000_import_applications.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const db = await openLocalDb();
async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'friend@example.com')", [FRIEND]);
const earlier = await as(FRIEND, "select public.add_job('Earlier Co', 'Eng', '', null, '2026-01-01', true) as r");
await applyMigrations(db, { from: MIGRATION });

const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const importRows = async (sub, rows, dup = "skip") =>
  (await one(sub, "select public.import_applications($1::jsonb, $2) as r", [JSON.stringify(rows), dup])).r;
const undoAll = async (sub, ids) =>
  (await one(sub, "select public.undo_actions($1::uuid[], $2::uuid) as r", [ids, ids[0]])).r;
const liveWithImport = async (sub, importId) =>
  (await one(sub, "select count(*)::int as n from public.applications where import_id = $1 and deleted_at is null", [importId])).n;

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

await check("Undo of an applications write logged before the migration still works", async () => {
  const r = await one(FRIEND, "select public.undo_action($1) as u", [earlier[0].r.action_id]);
  return [r.u.status === "done", r.u.status];
});

let first;
await check("an import inserts each row, marked as imported, with one action each", async () => {
  first = await importRows(FRIEND, [
    { company: " Acme ", position: "SWE", applied_date: "2026-11-02" },
    { company: "Globex", position: "Intern", applied_date: "2026-02-28", status: "rejected", link: "https://globex.example/jobs/1" },
  ]);
  const rows = await as(FRIEND, "select company, status, source, posting_url from public.applications where import_id = $1 order by company", [first.import_id]);
  return [
    first.status === "saved" && first.inserted === 2 && first.action_ids.length === 2
      && rows[0].company === "Acme" && rows[0].status === "Applied" && rows[1].status === "Rejected"
      && rows.every((r) => r.source === "import"),
    JSON.stringify({ first, rows }),
  ];
});

await check("undo_actions over the returned ids leaves none of the import live", async () => {
  const r = await undoAll(FRIEND, first.action_ids);
  return [r.status === "done" && (await liveWithImport(FRIEND, first.import_id)) === 0, JSON.stringify(r)];
});

await check("a duplicate of a live application is skipped when asked", async () => {
  await as(FRIEND, "insert into public.applications (company, position, applied_date, status) values ('Initech', 'Backend', '2026-10-01', 'Applied')");
  const r = await importRows(FRIEND, [
    { company: "INITECH", position: "backend", applied_date: "2026-12-01" },
    { company: "Hooli", position: "SRE", applied_date: "2026-12-01" },
  ]);
  const n = (await one(FRIEND, "select count(*)::int as n from public.applications where lower(company) = 'initech' and deleted_at is null")).n;
  return [r.inserted === 1 && r.skipped === 1 && r.replaced === 0 && n === 1, JSON.stringify(r)];
});

await check("replace updates the existing row, and its undo restores it exactly", async () => {
  const before = await one(FRIEND, "select to_jsonb(a) as j from public.applications a where lower(company) = 'initech' and deleted_at is null");
  const r = await importRows(FRIEND, [{ company: "initech", position: "BACKEND", applied_date: "2026-12-05", status: "Interview", link: "https://initech.example" }], "replace");
  const mid = await one(FRIEND, "select applied_date::text as d, status, posting_url, source from public.applications where id = $1", [before.j.id]);
  const u = await undoAll(FRIEND, r.action_ids);
  const after = await one(FRIEND, "select to_jsonb(a) as j from public.applications a where id = $1", [before.j.id]);
  return [
    r.replaced === 1 && r.inserted === 0 && mid.d === "2026-12-05" && mid.status === "Interview" && mid.posting_url === "https://initech.example"
      && mid.source === null && u.status === "done" && JSON.stringify(after.j) === JSON.stringify(before.j),
    JSON.stringify({ r, mid, u }),
  ];
});

await check("replace without a link keeps the row's link; a replace that changes nothing writes nothing", async () => {
  await importRows(FRIEND, [{ company: "Umbrella", position: "ML", applied_date: "2026-09-01", link: "https://umbrella.example" }]);
  const r = await importRows(FRIEND, [{ company: "Umbrella", position: "ML", applied_date: "2026-09-03" }], "replace");
  const row = await one(FRIEND, "select posting_url from public.applications where company = 'Umbrella' and deleted_at is null");
  const again = await importRows(FRIEND, [{ company: "Umbrella", position: "ML", applied_date: "2026-09-03" }], "replace");
  return [row.posting_url === "https://umbrella.example" && r.replaced === 1 && again.skipped === 1 && again.action_ids.length === 0, JSON.stringify({ r, again })];
});

for (const [name, bad] of [
  ["a missing position", { company: "X", position: " ", applied_date: "2026-01-01" }],
  ["Feb 30", { company: "X", position: "Y", applied_date: "2026-02-30" }],
  ["a US date", { company: "X", position: "Y", applied_date: "1/2/2026" }],
  ["an unknown status", { company: "X", position: "Y", applied_date: "2026-01-01", status: "Ghosted" }],
  ["a link that isn't http", { company: "X", position: "Y", applied_date: "2026-01-01", link: "javascript:alert(1)" }],
  ["a row that repeats an earlier one", { company: "good", position: "row", applied_date: "2026-01-01" }],
]) {
  await check(`${name} refuses the whole call, writing nothing`, async () => {
    const count = async () => (await one(FRIEND, "select count(*)::int as n from public.applications")).n;
    const n0 = await count();
    const r = await importRows(FRIEND, [{ company: "Good", position: "Row", applied_date: "2026-01-01" }, bad]);
    return [r.status === "invalid" && /Row 2/.test(r.detail) && (await count()) === n0, JSON.stringify(r)];
  });
}

await check("over 5,000 rows is refused", async () => {
  const rows = Array.from({ length: 5001 }, (_, i) => ({ company: `C${i}`, position: "P", applied_date: "2026-01-01" }));
  const r = await importRows(FRIEND, rows);
  return [r.status === "invalid", JSON.stringify(r)];
});

await check("a user's import never sees or replaces another user's rows", async () => {
  await importRows(OWNER, [{ company: "Shared Co", position: "Eng", applied_date: "2026-03-01" }]);
  const r = await importRows(FRIEND, [{ company: "Shared Co", position: "Eng", applied_date: "2026-04-01" }], "replace");
  const owner = await one(OWNER, "select applied_date::text as d, user_id from public.applications where company = 'Shared Co' and deleted_at is null");
  const friend = await one(FRIEND, "select count(*)::int as n from public.applications where company = 'Shared Co' and deleted_at is null");
  return [r.inserted === 1 && r.replaced === 0 && owner.d === "2026-03-01" && owner.user_id === OWNER && friend.n === 1, JSON.stringify({ r, owner })];
});

await check("an anonymous caller can't run it", async () => {
  const code = await db.transaction(async (tx) => {
    await tx.query("set local role anon");
    await tx.query("select public.import_applications('[]'::jsonb, 'skip')");
  }).then(() => null, (e) => e.code);
  return [code === "42501", code];
});

await check("5,000 rows import, then replace, then undo of each (timed)", async () => {
  const rows = (date) => Array.from({ length: 5000 }, (_, i) => ({ company: `Bulk ${i}`, position: "Eng", applied_date: date }));
  const timed = async (fn) => {
    const t = performance.now();
    const r = await fn();
    return [r, Math.round(performance.now() - t)];
  };
  const [r, importMs] = await timed(() => importRows(FRIEND, rows("2026-05-01")));
  const [re, replaceMs] = await timed(() => importRows(FRIEND, rows("2026-05-02"), "replace"));
  const [u1, undoReplaceMs] = await timed(() => undoAll(FRIEND, re.action_ids));
  const dates = await one(FRIEND, "select count(*)::int as n from public.applications where import_id = $1 and applied_date = '2026-05-01' and deleted_at is null", [r.import_id]);
  const [u2, undoMs] = await timed(() => undoAll(FRIEND, r.action_ids));
  return [
    r.inserted === 5000 && re.replaced === 5000 && u1.status === "done" && dates.n === 5000 && u2.status === "done"
      && (await liveWithImport(FRIEND, r.import_id)) === 0,
    `import ${importMs} ms, replace ${replaceMs} ms, undo replace ${undoReplaceMs} ms, undo import ${undoMs} ms (PGlite)`,
  ];
});

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${r.detail && (!r.ok || /ms/.test(r.detail)) ? `\n     ${r.detail}` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
