// Checks 20261226093713_private_journals on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-private-journals.mjs
//
// Turning it on writes both key rows at once and only once; another user can't read or write
// either table; adding a passkey; server writers get the caller's public key (and nothing with no
// user); once on, a journal entry, Season plan or update can only be written encrypted, while
// content ideas, accounts with it off and unchanged plain rows (soft delete, a date change) pass;
// Undo of an encrypted edit restores the previous envelope byte for byte; Undo that would bring
// back readable text is refused. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261226093713_private_journals.sql";
const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OTHER = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";
const TODAY = "2026-12-26";
const ENV1 = "talos-private:v1:sym:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const ENV2 = "talos-private:v1:sym:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
const SEALED = "talos-private:v1:sealed:CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";

const db = await openLocalDb();
async function as(sub, sql, params = [], role = "authenticated") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, `select ${sql} as r`, params)).r;
const fails = (sub, sql, params = [], role) => as(sub, sql, params, role).then(() => null, (e) => e.code ?? e.message);

// A plain entry and season written before the migration, as an existing account has them.
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);
const oldEntry = (await r(ME, "public.add_note('personal', $1, 'written before')", [TODAY])).row;
const oldSeason = (await r(ME, "public.add_season('Winter', 'plan before')")).row;
const journal = (await r(ME, "public.add_journal('Dreams')")).row;
await applyMigrations(db, { from: MIGRATION });

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const turnOn = (sub, cred = "cred-1") => r(sub, "public.turn_on_private_journals('cHVi', 'cHJpdg', 'cmVj', 'Y29weQ', $1, 'c2FsdA', 'd3JhcA')", [cred]);
const note = (sub, id) => one(sub, "select * from public.notes where id = $1", [id]);

await check("with it off, plain journal text is saved as today", async () => {
  const out = await r(ME, "public.add_note('personal', $1, 'still plain')", [TODAY]);
  return [out.status === "saved" && out.row.body === "still plain", JSON.stringify(out)];
});

await check("turning it on writes the keys and the first passkey together, once", async () => {
  const a = await turnOn(ME);
  const b = await turnOn(ME, "cred-x");
  const keys = await as(ME, "select * from public.private_journal_keys");
  const passkeys = await as(ME, "select credential_id from public.private_journal_passkeys");
  return [a.status === "saved" && b.status === "already_on" && keys.length === 1 && keys[0].user_id === ME && keys[0].encrypted_at === null
    && passkeys.length === 1 && passkeys[0].credential_id === "cred-1", JSON.stringify({ a, b, keys, passkeys })];
});

await check("another user sees none of it and can't add a passkey to it", async () => {
  const k = await as(OTHER, "select * from public.private_journal_keys");
  const p = await as(OTHER, "select * from public.private_journal_passkeys");
  const add = await r(OTHER, "public.add_private_journal_passkey('cred-2', 'c2FsdA', 'd3JhcA')");
  const direct = await fails(OTHER, "insert into public.private_journal_passkeys (user_id, credential_id, prf_salt, wrapped_data_key) values ($1, 'x', 'eA', 'eA')", [ME]);
  const update = await as(OTHER, "update public.private_journal_keys set encrypted_at = now() returning 1");
  return [k.length === 0 && p.length === 0 && add.status === "not_found" && direct && update.length === 0, JSON.stringify({ k, p, add, direct, update })];
});

await check("a second passkey is added once; keys can't be rewritten, only marked encrypted", async () => {
  const a = await r(ME, "public.add_private_journal_passkey('cred-2', 'c2FsdA', 'd3JhcA')");
  const b = await r(ME, "public.add_private_journal_passkey('cred-2', 'c2FsdA', 'd3JhcA')");
  const rewrite = await fails(ME, "update public.private_journal_keys set public_key = 'bWluZQ'");
  const del = await fails(ME, "delete from public.private_journal_passkeys");
  const done = await r(ME, "public.finish_private_journal_encryption()");
  const keys = await one(ME, "select encrypted_at from public.private_journal_keys");
  return [a.status === "saved" && b.status === "already_added" && rewrite && del && done.status === "saved" && keys.encrypted_at, JSON.stringify({ a, b, rewrite, del, done, keys })];
});

await check("server writers get the caller's public key, null with it off, and an error with no user", async () => {
  const mine = await r(ME, "public.private_journal_public_key()");
  const theirs = await r(OTHER, "public.private_journal_public_key()");
  const nobody = await fails(null, "select public.private_journal_public_key()", [], "service_role");
  return [mine === "cHVi" && theirs === null && nobody, JSON.stringify({ mine, theirs, nobody })];
});

await check("once on, plain journal entries, Season plans and updates are refused", async () => {
  const outs = [
    await fails(ME, "select public.add_note('personal', $1, 'readable')", [TODAY]),
    await fails(ME, "select public.add_note('custom', $1, 'readable', p_journal_id => $2)", [TODAY, journal.id]),
    await fails(ME, "select public.capture_journal_entry(gen_random_uuid(), 'uncategorized', $1, $2, 'a readable title', null, null)", [TODAY, ENV1]),
    await fails(ME, "select public.add_season('Spring', 'readable plan')"),
    await fails(ME, "select public.add_season_note($1, $2, null, 'readable update')", [oldSeason.id, TODAY]),
    await fails(ME, "select public.update_journal_entry($1, 'edited readable', null, $2, 'personal', null, null)", [oldEntry.id, TODAY]),
  ];
  return [outs.every((x) => x === "23514"), JSON.stringify(outs)];
});

await check("encrypted text, empty plans, content ideas and the other user's plain entries are saved", async () => {
  const a = await r(ME, "public.add_note('personal', $1, $2)", [TODAY, SEALED]);
  const b = await r(ME, "public.capture_journal_entry(gen_random_uuid(), 'uncategorized', $1, $2, $3, null, null)", [TODAY, ENV1, ENV2]);
  const c = await r(ME, "public.add_season('Spring', '')");
  const d = await r(ME, "public.add_season_note($1, $2, 'Review', $3)", [c.row.id, TODAY, ENV1]);
  const e = await r(ME, "public.add_note('content', $1, 'a content idea')", [TODAY]);
  const f = await r(OTHER, "public.add_note('personal', $1, 'other is off')", [TODAY]);
  return [[a, b, c, d, e, f].every((x) => x.status === "saved") && b.row.title === ENV2 && d.row.label === "Review", JSON.stringify({ a, b, c, d, e, f })];
});

await check("a plain row not yet re-saved can still be moved to a date, deleted, and re-saved encrypted", async () => {
  const moved = await r(ME, "public.update_journal_entry($1, 'written before', null, '2026-12-01', 'personal', null, null)", [oldEntry.id]);
  const resaved = await r(ME, "public.update_journal_entry($1, $2, null, '2026-12-01', 'personal', null, null)", [oldEntry.id, ENV1]);
  const extra = (await as(ME, "select id from public.notes where body = 'still plain'"))[0];
  const deleted = await r(ME, "public.delete_note($1)", [extra.id]);
  const season = await r(ME, "public.update_season($1, 'Winter renamed', 'plan before')", [oldSeason.id]);
  return [moved.status === "saved" && resaved.status === "saved" && resaved.row.body === ENV1 && deleted.status === "saved" && season.status === "saved",
    JSON.stringify({ moved, resaved, deleted, season })];
});

await check("a plain content idea can't be moved into a journal once on", async () => {
  const idea = (await as(ME, "select id from public.notes where kind = 'content'"))[0];
  // Only the owner can file content ideas, so the move is made directly, as a service writer could.
  const moved = await fails(ME, "update public.notes set kind = 'personal' where id = $1", [idea.id], "service_role");
  return [moved === "23514", moved];
});

await check("Undo of an encrypted edit restores the previous envelope byte for byte", async () => {
  const edit = await r(ME, "public.update_journal_entry($1, $2, null, '2026-12-01', 'personal', null, null)", [oldEntry.id, ENV2]);
  const undo = await r(ME, "public.undo_action($1)", [edit.action_id]);
  const row = await note(ME, oldEntry.id);
  return [edit.status === "saved" && undo.status === "done" && row.body === ENV1, JSON.stringify({ edit, undo, row })];
});

await check("Undo that would bring readable text back is refused, and the envelope stays", async () => {
  const resave = (await as(ME, "select id from public.actions where row_id = $1 and after->>'body' = $2 order by created_at", [oldEntry.id, ENV1]))[0];
  const undo = await fails(ME, "select public.undo_action($1)", [resave.id]);
  const row = await note(ME, oldEntry.id);
  return [undo === "23514" && row.body === ENV1, JSON.stringify({ undo, row })];
});

await check("anon can't call the functions or read the tables", async () => {
  const a = await fails(null, "select public.turn_on_private_journals('a','a','a','a','a','a','a')", [], "anon");
  const b = await fails(null, "select * from public.private_journal_keys", [], "anon");
  const c = await fails(null, "select public.private_journal_public_key()", [], "anon");
  return [a && b && c, JSON.stringify({ a, b, c })];
});

await check("account deletion deletes the key rows", async () => {
  const counts = (await as(null, "select public.delete_account_rows($1) as r", [ME], "service_role"))[0].r;
  return [counts.private_journal_keys === 1 && counts.private_journal_passkeys === 2, JSON.stringify(counts)];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
