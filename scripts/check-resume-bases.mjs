// Checks 20261224130000_resume_bases on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-resume-bases.mjs
//
// An account imported with the owner's two bases (SWE, AI/ML) and swe/aiml tags before the
// migration keeps every row byte for byte, and its templates still resolve to swe and aiml;
// prod's current calls (swe/aiml tags, positional update_resume_template) still work. A new base
// gets its own key and can tag entries, bullets and skill lines; a renamed legacy base keeps its
// key; certification and custom-section entries insert, and bad ones are refused; another user
// can't read, tag or remove any of it; each new write is undone by Undo.
// Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261224130000_resume_bases.sql";
const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OTHER = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";

const db = await openLocalDb();
async function as(sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (sub, sql, params) => (await as(sub, sql, params))[0];
const r = async (sub, sql, params) => (await one(sub, `select ${sql} as r`, params)).r;
const fails = (sub, sql, params = []) => as(sub, sql, params).then(() => null, (e) => e.code ?? e.message);
const undo = (sub, id) => r(sub, "public.undo_action($1::uuid)", [id]);
const keyOf = (sub, id) => r(sub, "(select public.resume_template_key(t) from public.resume_templates t where t.id = $1)", [id]);

// ==== Before: the owner's import ==============================================================
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);

const payload = {
  entries: [
    { key: "acme", kind: "experience", title: "Engineer", org: "Acme", dates_text: "2025", tags: ["swe", "aiml"],
      bullets: [{ key: "acme#0", body: "Built a thing", format: "latex", tags: ["swe"] }, { key: "acme#1", body: "Trained a model", format: "latex", tags: ["aiml"] }] },
    { key: "proj", kind: "project", title: "Talos", tech: "Next.js", dates_text: "2026", tags: ["aiml"], bullets: [] },
  ],
  skill_lines: [{ key: "lang", category: "Languages", body: "Go, Python", tags: ["swe"] }],
  templates: [
    { name: "SWE", preamble_tex: "\\documentclass{article}", header_tex: "H", section_order: ["Experience", "Projects", "Skills"], base_text: "x",
      base_selection: { entries: [{ entry_key: "acme", bullet_keys: ["acme#0"] }], skill_line_keys: ["lang"] } },
    { name: "AI/ML", preamble_tex: "\\documentclass{article}", header_tex: "H", section_order: ["Experience", "Projects"], base_text: "y",
      base_selection: { entries: [{ entry_key: "acme", bullet_keys: ["acme#1"] }, { entry_key: "proj", bullet_keys: [] }], skill_line_keys: [] } },
  ],
};
const imported = await r(ME, "public.import_resume_bank($1::jsonb)", [payload]);
if (imported?.status !== "saved") throw new Error(`setup import failed: ${JSON.stringify(imported)}`);
const tpl = async (name) => one(ME, "select * from public.resume_templates where name = $1 and deleted_at is null", [name]);
const swe = await tpl("SWE");
const aiml = await tpl("AI/ML");
const acme = await one(ME, "select * from public.resume_entries where title = 'Engineer'");

const dump = async () => JSON.stringify({
  entries: await as(ME, "select * from public.resume_entries order by id"),
  bullets: await as(ME, "select * from public.resume_bullets order by id"),
  lines: await as(ME, "select * from public.resume_skill_lines order by id"),
  templates: await as(ME, "select id, name, base_text, preamble_tex, header_tex, skills_open_tex, section_order, base_selection, line_fit, created_at, updated_at, deleted_at, user_id from public.resume_templates order by id"),
  actions: await as(ME, "select * from public.actions order by id"),
});
const before = await dump();

await applyMigrations(db, { from: MIGRATION });

// ==== Checks ===================================================================================
const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

// ---- Legacy ----
await check("no existing row changed: bank rows, templates (all old columns) and actions", async () => {
  const after = await dump();
  return [after === before, "rows differ"];
});

await check("every pre-migration template has tag_key null", async () => {
  const n = (await one(ME, "select count(*)::int as n from public.resume_templates where tag_key is not null")).n;
  return [n === 0, `n=${n}`];
});

await check("the SWE and AI/ML templates still resolve to swe and aiml", async () => {
  const a = await keyOf(ME, swe.id);
  const b = await keyOf(ME, aiml.id);
  return [a === "swe" && b === "aiml", `${a} ${b}`];
});

await check("prod's current calls still work: swe/aiml tags, positional update_resume_template", async () => {
  const b = await r(ME, "public.save_bullet_to_bank($1, 'Old-code bullet', 'plain', '{swe,aiml}')", [acme.id]);
  const t = await r(ME, "public.update_resume_template($1, null, null, 'H2')", [swe.id]);
  const e = await r(ME, "public.add_resume_entry('experience', 'Old-code role', 'Co', null, '2024', null, null, '{aiml}')");
  return [b.status === "saved" && t.status === "saved" && t.row.header_tex === "H2" && e.status === "saved", JSON.stringify({ b, t, e })];
});

await check("re-running the import changes nothing and logs nothing", async () => {
  const n0 = (await one(ME, "select count(*)::int as n from public.actions")).n;
  const again = await r(ME, "public.import_resume_bank($1::jsonb)", [{ ...payload, templates: [] }]);
  const n1 = (await one(ME, "select count(*)::int as n from public.actions")).n;
  return [again.status === "saved" && n1 === n0, JSON.stringify(again)];
});

// ---- New bases ----
let clinical;
await check("a blank base gets its id as its key, the default sections and an empty base", async () => {
  const out = await r(ME, "public.add_resume_template(null, ' Clinical ')");
  clinical = out.row;
  const key = await keyOf(ME, clinical.id);
  return [out.status === "saved" && clinical.name === "Clinical" && clinical.tag_key === clinical.id && key === clinical.id
    && clinical.preamble_tex === "" && JSON.stringify(clinical.section_order) === JSON.stringify(["education", "experience", "projects", "skills"])
    && JSON.stringify(clinical.base_selection) === JSON.stringify({ entries: [], skill_lines: [] }), JSON.stringify(out)];
});

await check("a new base named ML doesn't share AI/ML's key", async () => {
  const out = await r(ME, "public.add_resume_template(null, 'ML')");
  const key = await keyOf(ME, out.row.id);
  return [key === out.row.id && key !== "aiml", key];
});

await check("a copy keeps the source's LaTeX and base but gets its own key", async () => {
  const out = await r(ME, "public.add_resume_template($1, 'SWE copy')", [swe.id]);
  const key = await keyOf(ME, out.row.id);
  return [out.status === "saved" && key === out.row.id && out.row.preamble_tex === swe.preamble_tex
    && JSON.stringify(out.row.base_selection) === JSON.stringify(swe.base_selection), JSON.stringify(out)];
});

await check("a new base's key tags entries, bullets and skill lines", async () => {
  const k = clinical.tag_key;
  const e = await r(ME, "public.add_resume_entry('experience', 'Charge nurse', 'General Hospital', null, '2023', null, null, $1)", [[k]]);
  const b = await r(ME, "public.save_bullet_to_bank($1, 'Led a 12-bed unit', 'plain', $2)", [e.row.id, [k, "swe"]]);
  const l = await r(ME, "public.add_skill_line('Clinical', 'IV therapy, triage', $1)", [[k]]);
  const u = await r(ME, "public.update_resume_bullet($1, 'Led a 12-bed unit', 'plain', $2)", [b.row.id, [k]]);
  return [e.status === "saved" && b.status === "saved" && l.status === "saved" && u.status === "saved"
    && JSON.stringify(e.row.tags) === JSON.stringify([k]) && JSON.stringify(u.row.tags) === JSON.stringify([k]), JSON.stringify({ e, b, l, u })];
});

await check("tags that aren't keys are refused (functions and the table CHECK)", async () => {
  const a = await r(ME, "public.save_bullet_to_bank($1, 'x y', 'plain', '{\"not a key!\"}')", [acme.id]);
  const b = await r(ME, "public.add_skill_line('Q', 'w', '{\"-dash-first\"}')");
  const c = await fails(ME, "insert into public.resume_skill_lines (category, body, tags) values ('Z', 'z', '{SWE}')");
  const d = await r(ME, "public.add_skill_line('Q', 'w', '{\" SWE \"}')");
  return [a.status === "invalid" && b.status === "invalid" && c === "23514" && d.status === "saved" && JSON.stringify(d.row.tags) === JSON.stringify(["swe"]),
    JSON.stringify({ a, b, c, d })];
});

await check("renaming SWE freezes its key: still swe, and Undo puts the name and null tag_key back", async () => {
  const out = await r(ME, "public.update_resume_template($1, 'Software')", [swe.id]);
  const key = await keyOf(ME, swe.id);
  const u = await undo(ME, out.action_id);
  const back = await one(ME, "select name, tag_key from public.resume_templates where id = $1", [swe.id]);
  return [out.row.tag_key === "swe" && key === "swe" && u.status === "done" && back.name === "SWE" && back.tag_key === null,
    JSON.stringify({ out: out.row.tag_key, key, u: u.status, back })];
});

await check("renaming a new base keeps its id key", async () => {
  const out = await r(ME, "public.update_resume_template($1, 'Clinical (ICU)')", [clinical.id]);
  return [out.row.tag_key === clinical.id, out.row.tag_key];
});

await check("Undo of adding a base soft-deletes it", async () => {
  const out = await r(ME, "public.add_resume_template(null, 'Teaching')");
  const u = await undo(ME, out.action_id);
  const row = await one(ME, "select deleted_at from public.resume_templates where id = $1", [out.row.id]);
  return [u.status === "done" && row.deleted_at, JSON.stringify(u)];
});

await check("removing a base is a soft delete that keeps bank tags; Undo restores it", async () => {
  const out = await r(ME, "public.remove_resume_template($1)", [clinical.id]);
  const gone = await one(ME, "select deleted_at from public.resume_templates where id = $1", [clinical.id]);
  const tagged = (await one(ME, "select count(*)::int as n from public.resume_entries where $1 = any(tags)", [clinical.tag_key])).n;
  const again = await r(ME, "public.remove_resume_template($1)", [clinical.id]);
  const u = await undo(ME, out.action_id);
  const back = await one(ME, "select deleted_at, tag_key from public.resume_templates where id = $1", [clinical.id]);
  return [out.status === "saved" && gone.deleted_at && tagged === 1 && again.status === "not_found" && u.status === "done"
    && back.deleted_at === null && back.tag_key === clinical.id, JSON.stringify({ out: out.status, tagged, again, u: u.status, back })];
});

// ---- New kinds ----
await check("a certification inserts; one without a name is refused", async () => {
  const ok = await r(ME, "public.add_resume_entry('certification', 'BLS', 'American Heart Association', null, 'May 2025', null, null)");
  const bad = await r(ME, "public.add_resume_entry('certification', ' ', 'AHA', null, null, null, null)");
  const b = await r(ME, "public.save_bullet_to_bank($1, 'Renewed every two years', 'plain', '{}')", [ok.row.id]);
  return [ok.status === "saved" && ok.row.kind === "certification" && bad.status === "invalid" && b.status === "saved", JSON.stringify({ ok, bad, b })];
});

await check("a custom section entry inserts with its title tidied; the same key in another section is separate", async () => {
  const a = await r(ME, "public.add_resume_entry('custom:  Clinical   rotations ', 'ICU', 'Mercy', null, '2024', null, null)");
  const same = await r(ME, "public.add_resume_entry('custom:Clinical rotations', 'icu', 'mercy', null, '2024', null, null)");
  const other = await r(ME, "public.add_resume_entry('custom:Volunteering', 'ICU', 'Mercy', null, '2024', null, null)");
  return [a.status === "saved" && a.row.kind === "custom:Clinical rotations" && same.status === "exists" && other.status === "saved",
    JSON.stringify({ a: a.row?.kind, same: same.status, other: other.status })];
});

await check("bad kinds are refused: blank or overlong custom title, an untitled custom entry, an unknown kind", async () => {
  const outs = [
    await r(ME, "public.add_resume_entry('custom:   ', 'x', null, null, null, null, null)"),
    await r(ME, "public.add_resume_entry($1, 'x', null, null, null, null, null)", ["custom:" + "x".repeat(101)]),
    await r(ME, "public.add_resume_entry('custom:Awards', null, null, null, '2024', null, null)"),
    await r(ME, "public.add_resume_entry('award', 'x', null, null, null, null, null)"),
  ];
  const c = await fails(ME, "insert into public.resume_entries (kind, title) values ('custom: Untidy', 'x')");
  return [outs.every((o) => o.status === "invalid") && c === "23514", JSON.stringify({ outs, c })];
});

await check("Undo of adding a certification and a custom entry soft-deletes them", async () => {
  const a = await r(ME, "public.add_resume_entry('certification', 'ACLS', null, null, null, null, null)");
  const b = await r(ME, "public.add_resume_entry('custom:Publications', 'Paper', 'Journal', null, '2023', null, null)");
  const ua = await undo(ME, a.action_id);
  const ub = await undo(ME, b.action_id);
  const n = (await one(ME, "select count(*)::int as n from public.resume_entries where id = any($1) and deleted_at is not null", [[a.row.id, b.row.id]])).n;
  return [ua.status === "done" && ub.status === "done" && n === 2, JSON.stringify({ ua, ub, n })];
});

await check("editing a custom entry keeps its kind; its fields and tags update", async () => {
  const e = await one(ME, "select * from public.resume_entries where kind = 'custom:Volunteering'");
  const out = await r(ME, "public.update_resume_entry($1, 'Shelter', 'Mercy', null, '2024', null, null, $2)", [e.id, [clinical.tag_key]]);
  return [out.status === "saved" && out.row.kind === "custom:Volunteering" && out.row.title === "Shelter", JSON.stringify(out)];
});

// ---- Other users ----
await check("another user can't see, rename, remove, copy or key any of it", async () => {
  const seen = (await one(OTHER, "select count(*)::int as n from public.resume_templates")).n
    + (await one(OTHER, "select count(*)::int as n from public.resume_entries")).n;
  const rename = await r(OTHER, "public.update_resume_template($1, 'Mine')", [clinical.id]);
  const remove = await r(OTHER, "public.remove_resume_template($1)", [clinical.id]);
  const copy = await r(OTHER, "public.add_resume_template($1, 'Stolen')", [clinical.id]);
  const key = await keyOf(OTHER, clinical.id);
  const mine = (await one(ME, "select id from public.actions where table_name = 'resume_templates' and undone_at is null order by created_at desc limit 1")).id;
  const undoMine = await undo(OTHER, mine);
  return [seen === 0 && rename.status === "not_found" && remove.status === "not_found" && copy.status === "not_found" && key === null
    && undoMine.status === "not_found", JSON.stringify({ seen, rename, remove, copy, key, undoMine })];
});

await check("another user's bases are their own: same name allowed, keys differ", async () => {
  const out = await r(OTHER, "public.add_resume_template(null, 'Clinical (ICU)')");
  const k = await keyOf(OTHER, out.row.id);
  return [out.status === "saved" && k === out.row.id && k !== clinical.tag_key, JSON.stringify(out)];
});

// ==== Report ===================================================================================
let failed = 0;
for (const x of results) {
  if (!x.ok) failed++;
  console.log(`${x.ok ? "PASS" : "FAIL"}  ${x.id}${x.ok ? "" : `\n      ${x.detail}`}`);
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
