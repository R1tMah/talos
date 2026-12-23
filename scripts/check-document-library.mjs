// Checks 20261223170000_document_library on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-document-library.mjs
//
// A document made with its first version in one call; versions added, labelled, duplicated,
// archived and removed, each undone; the working copy switched; a version's content can't be
// changed; a version linked to a to-apply item keeps its opportunity and snapshot through
// applying, a rename, a new working copy and the version's removal; resume PDFs and job
// attachment files stay exactly as they were, listed read-only and copied in as new versions;
// another user can't read, link, sign or write any of it; account deletion takes it all.
//
// Storage is stubbed (scripts/db-local/stubs.sql): the policies run, object bytes don't exist,
// so an "upload" is an insert into storage.objects, and a signed link is a read of the object's
// row under the policies (Storage signs only what the caller can select). What PGlite can't
// model: Storage's own enforcement of the bucket's allowed types and 10 MB (the functions check
// both again from the object's metadata, which is checked here), and the signing endpoint.
// Exits 1 if any check fails. tests/db/document_library.sql checks the same once applied.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";

const MIGRATION = "20261223170000_document_library.sql";
const ME = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
const OTHER = "0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d";
const uuid = () => crypto.randomUUID();
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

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

// ==== Before: an account with legacy files ===================================================
await applyMigrations(db, { to: MIGRATION });
await db.query("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);

const toApply = (await r(ME, "public.add_application_reminder('Acme', 'Nurse', '2026-12-01')")).row;
const applied = (await r(ME, "public.save_application('Globex', 'Teacher', '2026-12-02', 'Applied', null)")).row;
const otherApp = (await r(OTHER, "public.save_application('Initech', 'Chef', '2026-12-02', 'Applied', null)")).row;

const object = (bucket, name, mime, size = 1000) => db.query(
  "insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)", [bucket, name, { size, mimetype: mime }]);
const legacyResumePath = `${ME}/${applied.id}/${uuid()}.pdf`;
await object("resumes", legacyResumePath, PDF);
const legacyResume = (await r(ME, "public.attach_resume_pdf($1, null, $2)", [applied.id, legacyResumePath])).row;
const legacyFilePath = `${ME}/${toApply.id}/${uuid()}`;
await object("job-attachments", legacyFilePath, DOCX);
const legacyFile = (await r(ME, "public.attach_job_file(null, $1, $2, 'Cover letter.docx')", [toApply.id, legacyFilePath])).row;

const legacyBefore = JSON.stringify({
  resumes: await as(ME, "select * from public.application_resumes order by id"),
  attachments: await as(ME, "select * from public.job_attachments order by id"),
});

await applyMigrations(db, { from: MIGRATION });

// ==== Checks =================================================================================
const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}
const upload = (sub, name, mime = PDF, size = 1000) => fails(sub, "insert into storage.objects (bucket_id, name, metadata) values ('documents', $1, $2)", [name, { size, mimetype: mime }]);
const sees = async (sub, name) => (await one(sub, "select count(*)::int as n from storage.objects where bucket_id = 'documents' and name = $1", [name])).n === 1;
const doc = (sub, id) => one(sub, "select * from public.documents where id = $1", [id]);
const version = (sub, id) => one(sub, "select * from public.document_versions where id = $1", [id]);
const SNAPSHOT = ["id", "opportunity_id", "version_id", "document_id", "document_name", "document_kind", "version_label", "format", "file_path", "file_name", "file_type", "file_bytes", "url"];
const sameLink = (a, b) => SNAPSHOT.every((k) => a[k] === b[k]);
const undoAll = (sub, out) => r(sub, "public.undo_actions($1::uuid[], $2::uuid)", [[...out.action_ids].reverse(), out.action_id]);

await check("the bucket is private, 10 MB, with job attachments' types", async () => {
  const b = (await db.query("select * from storage.buckets where id = 'documents'")).rows[0];
  const types = (await db.query("select public.job_attachment_types() as t")).rows[0].t;
  return [b.public === false && Number(b.file_size_limit) === 10485760 && JSON.stringify(b.allowed_mime_types) === JSON.stringify(types), JSON.stringify(b)];
});

// ---- Create with first version ----
const docId = uuid();
const firstPath = `${ME}/${docId}/${uuid()}`;
let created;
await check("upload into the caller's folder, then create the document with that file in one call", async () => {
  const up = await upload(ME, firstPath);
  created = await r(ME, "public.create_document('resume', ' General resume ', $1, $2, 'Résumé.pdf', p_label => 'Fall 2026')", [docId, firstPath]);
  const d = await doc(ME, docId);
  return [up === null && created.status === "saved" && d.name === "General resume" && d.current_version_id === created.version.id
    && created.version.source === "upload" && created.version.file_type === PDF && created.version.file_bytes === 1000
    && created.version.file_name === "Résumé.pdf" && created.version.label === "Fall 2026" && created.action_ids.length === 3
    && created.action_id === created.action_ids[2], JSON.stringify(created)];
});

await check("a retry of the same create finds its document: saved, no action", async () => {
  const again = await r(ME, "public.create_document('resume', 'General resume', $1, $2, 'Résumé.pdf')", [docId, firstPath]);
  const n = (await one(ME, "select count(*)::int as n from public.document_versions")).n;
  return [again.status === "saved" && again.action_id === null && again.version.id === created.version.id && n === 1, JSON.stringify(again)];
});

await check("create refuses a file that wasn't uploaded, and leaves nothing behind", async () => {
  const id = uuid();
  const out = await r(ME, "public.create_document('cv', 'CV', $1, $2, 'cv.pdf')", [id, `${ME}/${id}/${uuid()}`]);
  const left = await doc(ME, id);
  return [out.status === "invalid" && !left, JSON.stringify({ out, left })];
});

await check("create refuses a path outside the caller's folder or another document's folder", async () => {
  const id = uuid();
  const otherFolder = `${OTHER}/${id}/${uuid()}`;
  await object("documents", otherFolder, PDF);
  const a = await r(ME, "public.create_document('cv', 'CV', $1, $2, 'cv.pdf')", [id, otherFolder]);
  const b = await r(ME, "public.create_document('cv', 'CV', $1, $2, 'cv.pdf')", [id, firstPath]);
  return [a.status === "invalid" && b.status === "invalid", JSON.stringify({ a, b })];
});

await check("Undo of a create with its file reverts all three steps", async () => {
  const id = uuid();
  const p = `${ME}/${id}/${uuid()}`;
  await upload(ME, p);
  const out = await r(ME, "public.create_document('cover_letter', 'Letter', $1, $2, 'l.pdf')", [id, p]);
  const u = await undoAll(ME, out);
  const d = await doc(ME, id);
  const v = await version(ME, out.version.id);
  return [u.status === "done" && d.deleted_at && d.current_version_id === null && v.deleted_at, JSON.stringify({ u, d, v })];
});

// ---- Add version, working copy ----
let v2;
await check("add a version: it becomes the working copy; Undo puts the old one back", async () => {
  const p = `${ME}/${docId}/${uuid()}`;
  await upload(ME, p, DOCX, 2000);
  const out = await r(ME, "public.add_document_version($1, $2, 'Résumé v2.docx', p_label => 'v2 – nursing')", [docId, p]);
  const switched = (await doc(ME, docId)).current_version_id === out.row.id;
  const u = await undoAll(ME, out);
  const back = (await doc(ME, docId)).current_version_id === created.version.id;
  const gone = !!(await version(ME, out.row.id)).deleted_at;
  // Again, kept this time.
  const p2 = `${ME}/${docId}/${uuid()}`;
  await upload(ME, p2, DOCX, 2000);
  v2 = (await r(ME, "public.add_document_version($1, $2, 'Résumé v2.docx', p_label => 'v2 – nursing')", [docId, p2])).row;
  return [out.status === "saved" && switched && u.status === "done" && back && gone && v2.file_type === DOCX, JSON.stringify({ out, u })];
});

await check("add a version refuses a type the bucket doesn't allow, and an object over 10 MB", async () => {
  const a = `${ME}/${docId}/${uuid()}`;
  const b = `${ME}/${docId}/${uuid()}`;
  await object("documents", a, "text/html");
  await object("documents", b, PDF, 10485761);
  const x = await r(ME, "public.add_document_version($1, $2, 'x.html')", [docId, a]);
  const y = await r(ME, "public.add_document_version($1, $2, 'y.pdf')", [docId, b]);
  return [x.status === "invalid" && y.status === "invalid", JSON.stringify({ x, y })];
});

await check("a link version: normalized links only, at most 2,048 characters", async () => {
  const ok = await r(ME, "public.add_document_version($1, p_url => ' https://example.com/portfolio ', p_make_current => false)", [docId]);
  const bad = await r(ME, "public.add_document_version($1, p_url => 'javascript:alert(1)')", [docId]);
  const long = await r(ME, "public.add_document_version($1, p_url => $2)", [docId, `https://e.com/${"a".repeat(2040)}`]);
  return [ok.status === "saved" && ok.row.url === "https://example.com/portfolio" && ok.row.format === "link" && ok.action_ids.length === 1
    && bad.status === "invalid" && long.status === "invalid", JSON.stringify({ ok, bad, long })];
});

await check("switch the working copy, and Undo it", async () => {
  const out = await r(ME, "public.set_document_working_copy($1, $2)", [docId, created.version.id]);
  const now = (await doc(ME, docId)).current_version_id;
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const back = (await doc(ME, docId)).current_version_id;
  return [out.status === "saved" && now === created.version.id && u.status === "done" && back === v2.id, JSON.stringify({ out, u })];
});

await check("a version's content can't be updated, even directly", async () => {
  const codes = [];
  for (const set of ["file_path = file_path || 'x'", "file_name = 'other.pdf'", "file_type = 'text/plain'", "file_bytes = 1",
                     "document_id = gen_random_uuid()", "source = 'link'"]) {
    codes.push(await fails(ME, `update public.document_versions set ${set} where id = $1`, [v2.id]));
  }
  const label = await fails(ME, "update public.document_versions set label = 'ok' where id = $1", [v2.id]);
  await as(ME, "update public.document_versions set label = 'v2 – nursing' where id = $1", [v2.id]);
  return [codes.every((c) => c !== null) && label === null, JSON.stringify(codes)];
});

await check("relabel a version and Undo it; a blank label clears it", async () => {
  const out = await r(ME, "public.set_document_version_label($1, '  v2 final ')", [v2.id]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const blank = await r(ME, "public.set_document_version_label($1, '  ')", [v2.id]);
  const cleared = (await version(ME, v2.id)).label;
  await r(ME, "public.undo_action($1)", [blank.action_id]);
  return [out.row.label === "v2 final" && u.status === "done" && (await version(ME, v2.id)).label === "v2 – nursing" && cleared === null, JSON.stringify({ out, blank })];
});

await check("rename a document and change its kind; Undo it", async () => {
  const out = await r(ME, "public.update_document($1, 'Nursing resume', 'cv')", [docId]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const d = await doc(ME, docId);
  const blank = await r(ME, "public.update_document($1, ' ')", [docId]);
  return [out.row.name === "Nursing resume" && out.row.kind === "cv" && u.status === "done" && d.name === "General resume" && d.kind === "resume"
    && blank.status === "invalid", JSON.stringify({ out, d })];
});

// ---- Duplicate ----
let dup;
await check("duplicate a version into a new document: same content, shared object, source duplicate", async () => {
  const out = await r(ME, "public.create_document('resume', 'Teaching resume', p_from_version_id => $1, p_label => 'from nursing')", [v2.id]);
  dup = out.version;
  const d = await doc(ME, out.row.id);
  return [out.status === "saved" && dup.source === "duplicate" && dup.duplicated_from_id === v2.id && dup.file_path === v2.file_path
    && dup.file_name === v2.file_name && dup.label === "from nursing" && d.current_version_id === dup.id, JSON.stringify(out)];
});

await check("duplicate within a document, and Undo it", async () => {
  const out = await r(ME, "public.add_document_version($1, p_from_version_id => $2, p_make_current => false)", [docId, created.version.id]);
  const u = await undoAll(ME, out);
  return [out.status === "saved" && out.row.label === "Fall 2026" && u.status === "done" && (await version(ME, out.row.id)).deleted_at, JSON.stringify(out)];
});

// ---- Archive / remove ----
await check("archive and unarchive a document, each undone", async () => {
  const a = await r(ME, "public.archive_document($1)", [docId]);
  const ua = await r(ME, "public.undo_action($1)", [a.action_id]);
  const back = (await doc(ME, docId)).archived_at;
  const again = await r(ME, "public.archive_document($1)", [docId]);
  const un = await r(ME, "public.archive_document($1, false)", [docId]);
  const uu = await r(ME, "public.undo_action($1)", [un.action_id]);
  const archived = (await doc(ME, docId)).archived_at;
  await r(ME, "public.archive_document($1, false)", [docId]);
  return [a.row.archived_at && ua.status === "done" && back === null && again.status === "saved" && uu.status === "done" && archived, JSON.stringify({ a, un })];
});

await check("archiving the working copy clears it; Undo puts both back", async () => {
  const out = await r(ME, "public.change_document_version($1, 'archive')", [v2.id]);
  const cleared = (await doc(ME, docId)).current_version_id;
  const u = await undoAll(ME, out);
  const d = await doc(ME, docId);
  const v = await version(ME, v2.id);
  return [out.action_ids.length === 2 && cleared === null && u.status === "done" && d.current_version_id === v2.id && v.archived_at === null, JSON.stringify(out)];
});

await check("remove a version (not the working copy) and Undo it", async () => {
  const out = await r(ME, "public.change_document_version($1, 'remove')", [created.version.id]);
  const u = await undoAll(ME, out);
  return [out.action_ids.length === 1 && out.row.deleted_at && u.status === "done" && (await version(ME, created.version.id)).deleted_at === null, JSON.stringify(out)];
});

await check("remove a document and Undo it", async () => {
  const out = await r(ME, "public.remove_document($1)", [docId]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  return [out.row.deleted_at && u.status === "done" && (await doc(ME, docId)).deleted_at === null, JSON.stringify(out)];
});

// ---- Legacy files ----
await check("resume PDFs and job attachment files are untouched", async () => {
  const now = JSON.stringify({
    resumes: await as(ME, "select * from public.application_resumes order by id"),
    attachments: await as(ME, "select * from public.job_attachments order by id"),
  });
  return [now === legacyBefore, now];
});

await check("list_legacy_document_files lists both with their job, read-only", async () => {
  const rows = await as(ME, "select * from public.list_legacy_document_files()");
  const res = rows.find((x) => x.source_id === legacyResume.id);
  const att = rows.find((x) => x.source_id === legacyFile.id);
  return [rows.length === 2 && res.bucket === "resumes" && res.path === legacyResumePath && res.company === "Globex" && res.opportunity_id === applied.id
    && att.bucket === "job-attachments" && att.file_name === "Cover letter.docx" && att.company === "Acme" && att.opportunity_id === toApply.id
    && res.copied_version_id === null, JSON.stringify(rows)];
});

await check("copy a legacy file into the library: a new version, source legacy_copy, the original unchanged", async () => {
  const id = uuid();
  const p = `${ME}/${id}/${uuid()}`;
  await upload(ME, p, DOCX);
  const out = await r(ME, "public.create_document('cover_letter', 'Cover letter', $1, $2, 'Cover letter.docx', p_copied_from_table => 'job_attachments', p_copied_from_id => $3)",
    [id, p, legacyFile.id]);
  const listed = (await as(ME, "select * from public.list_legacy_document_files()")).find((x) => x.source_id === legacyFile.id);
  const orig = await one(ME, "select * from public.job_attachments where id = $1", [legacyFile.id]);
  return [out.status === "saved" && out.version.source === "legacy_copy" && out.version.copied_from_id === legacyFile.id
    && listed.copied_version_id === out.version.id && JSON.stringify(orig) === JSON.stringify(JSON.parse(legacyBefore).attachments.find((a) => a.id === legacyFile.id)),
    JSON.stringify(out)];
});

await check("copying from another user's legacy file is refused", async () => {
  const p = `${OTHER}/${otherApp.id}/${uuid()}.pdf`;
  await object("resumes", p, PDF);
  const theirs = (await r(OTHER, "public.attach_resume_pdf($1, null, $2)", [otherApp.id, p])).row;
  const np = `${ME}/${docId}/${uuid()}`;
  await upload(ME, np);
  const out = await r(ME, "public.add_document_version($1, $2, 'x.pdf', p_copied_from_table => 'application_resumes', p_copied_from_id => $3)", [docId, np, theirs.id]);
  return [out.status === "not_found", JSON.stringify(out)];
});

// ---- Linking to an opportunity ----
let link;
await check("link a version to a to-apply item: keyed by the opportunity, snapshot taken", async () => {
  link = (await r(ME, "public.link_document_version($1, $2)", [toApply.id, v2.id])).row;
  return [link.opportunity_id === toApply.id && link.use === "intended" && link.document_name === "General resume" && link.document_kind === "resume"
    && link.version_label === "v2 – nursing" && link.file_path === v2.file_path && link.file_name === v2.file_name && link.document_id === docId, JSON.stringify(link)];
});

await check("linking the same version again changes nothing; asking for submitted marks it", async () => {
  const same = await r(ME, "public.link_document_version($1, $2)", [toApply.id, v2.id]);
  const n = (await one(ME, "select count(*)::int as n from public.opportunity_documents")).n;
  return [same.status === "saved" && same.action_id === null && same.row.id === link.id && n === 1, JSON.stringify(same)];
});

let appliedFromToApply;
await check("apply the to-apply item: the link still resolves to the same opportunity, same snapshot", async () => {
  appliedFromToApply = (await r(ME, "public.apply_application_reminder($1, '2026-12-05')", [toApply.id])).row;
  const viaApp = await as(ME, "select * from public.list_opportunity_documents($1)", [appliedFromToApply.id]);
  const viaToApply = await as(ME, "select * from public.list_opportunity_documents($1)", [toApply.id]);
  return [viaApp.length === 1 && sameLink(viaApp[0], link) && viaApp[0].use === link.use && viaToApply.length === 1 && viaToApply[0].id === link.id,
    JSON.stringify({ viaApp, link, viaToApply })];
});

await check("mark it submitted, and Undo it", async () => {
  const out = await r(ME, "public.set_opportunity_document_use($1, 'submitted')", [link.id]);
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const back = await one(ME, "select use, submitted_at from public.opportunity_documents where id = $1", [link.id]);
  const again = await r(ME, "public.set_opportunity_document_use($1, 'submitted')", [link.id]);
  return [out.row.use === "submitted" && out.row.submitted_at && u.status === "done" && back.use === "intended" && back.submitted_at === null
    && again.row.use === "submitted", JSON.stringify(out)];
});

await check("rename the document, switch its working copy, remove the version: the application's link is unchanged", async () => {
  await r(ME, "public.update_document($1, 'Renamed resume')", [docId]);
  await r(ME, "public.set_document_working_copy($1, $2)", [docId, created.version.id]);
  await r(ME, "public.change_document_version($1, 'remove')", [v2.id]);
  const now = (await as(ME, "select * from public.list_opportunity_documents($1)", [appliedFromToApply.id]))[0];
  return [sameLink(now, link) && now.document_name === "General resume" && (await sees(ME, now.file_path)), JSON.stringify(now)];
});

await check("a link's version and snapshot can't be updated, even directly", async () => {
  const a = await fails(ME, "update public.opportunity_documents set document_name = 'x' where id = $1", [link.id]);
  const b = await fails(ME, "update public.opportunity_documents set version_id = $2 where id = $1", [link.id, created.version.id]);
  const c = await fails(ME, "update public.opportunity_documents set opportunity_id = $2 where id = $1", [link.id, applied.id]);
  return [a && b && c, JSON.stringify({ a, b, c })];
});

await check("a direct insert can't fake a snapshot: the trigger takes it from the version", async () => {
  const row = (await as(ME, "insert into public.opportunity_documents (opportunity_id, version_id, document_id, use, document_name, document_kind, format, file_path) values ($1, $2, $2, 'intended', 'Fake', 'other', 'link', null) returning *",
    [applied.id, created.version.id]))[0];
  await r(ME, "public.unlink_opportunity_document($1)", [row.id]);
  return [row.document_name === "Renamed resume" && row.document_kind === "resume" && row.format === "file" && row.file_path === created.version.file_path && row.document_id === docId, JSON.stringify(row)];
});

await check("linking a removed version, or a version of a removed document, is refused", async () => {
  const a = await r(ME, "public.link_document_version($1, $2)", [applied.id, v2.id]);
  return [a.status === "not_found", JSON.stringify(a)];
});

await check("unlink, and Undo it", async () => {
  const out = await r(ME, "public.unlink_opportunity_document($1)", [link.id]);
  const gone = (await as(ME, "select * from public.list_opportunity_documents($1)", [toApply.id])).length;
  const u = await r(ME, "public.undo_action($1)", [out.action_id]);
  const back = (await as(ME, "select * from public.list_opportunity_documents($1)", [toApply.id])).length;
  return [out.status === "saved" && gone === 0 && u.status === "done" && back === 1, JSON.stringify(out)];
});

await check("Undo of applying keeps the link on the same opportunity", async () => {
  await r(ME, "public.delete_application($1)", [appliedFromToApply.id]);
  const rows = await as(ME, "select * from public.list_opportunity_documents($1)", [toApply.id]);
  return [rows.length === 1 && rows[0].id === link.id, JSON.stringify(rows)];
});

await check("after Undo of applying, a moved legacy file is listed with the reopened to-apply item", async () => {
  const att = (await as(ME, "select * from public.list_legacy_document_files()")).find((x) => x.source_id === legacyFile.id);
  return [att && att.to_apply_id === toApply.id && att.application_id === null && att.company === "Acme" && att.opportunity_id === toApply.id, JSON.stringify(att)];
});

// ---- Cross-user ----
await check("another user sees none of the three tables' rows", async () => {
  const n = await one(OTHER, "select (select count(*) from public.documents)::int + (select count(*) from public.document_versions)::int + (select count(*) from public.opportunity_documents)::int as n");
  const legacy = (await as(OTHER, "select * from public.list_legacy_document_files()")).filter((x) => x.source_table !== "application_resumes" || x.source_id === undefined);
  return [n.n === 0 && legacy.every((x) => x.company === "Initech"), JSON.stringify({ n, legacy })];
});

await check("another user can't read (sign) or upload into the owner's folder", async () => {
  const read = await sees(OTHER, firstPath);
  const up = await upload(OTHER, `${ME}/${docId}/${uuid()}`);
  const mine = await sees(ME, firstPath);
  return [!read && up === "42501" && mine, JSON.stringify({ read, up, mine })];
});

await check("nobody can update or delete a stored document file", async () => {
  const upd = (await as(ME, "with u as (update storage.objects set metadata = '{}' where bucket_id = 'documents' and name = $1 returning 1) select count(*)::int as n from u", [firstPath]))[0].n;
  const del = (await as(ME, "with d as (delete from storage.objects where bucket_id = 'documents' and name = $1 returning 1) select count(*)::int as n from d", [firstPath]))[0].n;
  return [upd === 0 && del === 0, JSON.stringify({ upd, del })];
});

await check("every write function treats another user's ids as not found", async () => {
  const outs = {
    add: await r(OTHER, "public.add_document_version($1, p_url => 'https://x.com')", [docId]),
    dup: await r(OTHER, "public.create_document('resume', 'Mine', p_from_version_id => $1)", [created.version.id]),
    update: await r(OTHER, "public.update_document($1, 'x')", [docId]),
    working: await r(OTHER, "public.set_document_working_copy($1, null)", [docId]),
    label: await r(OTHER, "public.set_document_version_label($1, 'x')", [created.version.id]),
    archive: await r(OTHER, "public.archive_document($1)", [docId]),
    remove: await r(OTHER, "public.remove_document($1)", [docId]),
    change: await r(OTHER, "public.change_document_version($1, 'remove')", [created.version.id]),
    linkTheirVersion: await r(OTHER, "public.link_document_version($1, $2)", [otherApp.id, created.version.id]),
    linkMyOpp: await r(ME, "public.link_document_version($1, $2)", [otherApp.id, created.version.id]),
    use: await r(OTHER, "public.set_opportunity_document_use($1, 'submitted')", [link.id]),
    unlink: await r(OTHER, "public.unlink_opportunity_document($1)", [link.id]),
  };
  const createSameId = await r(OTHER, "public.create_document('resume', 'Mine', $1)", [docId]);
  const list = await as(OTHER, "select * from public.list_opportunity_documents($1)", [toApply.id]);
  const state = await r(OTHER, "public.document_path_state($1)", [firstPath]);
  return [Object.values(outs).every((o) => o.status === "not_found") && createSameId.status === "invalid" && list.length === 0 && state === "none",
    JSON.stringify({ outs, createSameId, state })];
});

await check("direct inserts naming another user's document, version or opportunity are refused", async () => {
  const otherDoc = (await r(OTHER, "public.create_document('other', 'Theirs')")).row;
  const a = await fails(ME, "insert into public.document_versions (document_id, format, source, url) values ($1, 'link', 'link', 'https://x.com')", [otherDoc.id]);
  const b = await fails(OTHER, "insert into public.opportunity_documents (opportunity_id, version_id, document_id, use, document_name, document_kind, format) values ($1, $2, $3, 'intended', '', '', 'file')",
    [otherApp.id, created.version.id, docId]);
  const c = await fails(ME, "insert into public.opportunity_documents (opportunity_id, version_id, document_id, use, document_name, document_kind, format) values ($1, $2, $3, 'intended', '', '', 'file')",
    [otherApp.id, created.version.id, docId]);
  const d = await fails(ME, "insert into public.document_versions (document_id, format, source, file_path, file_name, file_type, file_bytes) values ($1, 'file', 'upload', $2, 'x', 'application/pdf', 1)",
    [docId, `${OTHER}/${docId}/${uuid()}`]);
  const e = await fails(OTHER, "insert into public.documents (user_id, kind, name) values ($1, 'other', 'x')", [ME]);
  return [a && b && c && d && e, JSON.stringify({ a, b, c, d, e })];
});

await check("anon can't call the functions or read the tables", async () => {
  const a = await fails(null, "select public.list_legacy_document_files()", [], "anon");
  const b = await fails(null, "select * from public.documents", [], "anon");
  return [a && b, JSON.stringify({ a, b })];
});

await check("document_path_state: live, removed, none", async () => {
  const live = await r(ME, "public.document_path_state($1)", [firstPath]);
  const removed = await r(ME, "public.document_path_state($1)", [v2.file_path]);
  const none = await r(ME, "public.document_path_state($1)", [`${ME}/${docId}/${uuid()}`]);
  return [live === "live" && removed === "removed" && none === "none", JSON.stringify({ live, removed, none })];
});

await check("account deletion lists the user's document files and deletes every row", async () => {
  const paths = (await as(null, "select * from public.account_storage_paths($1)", [ME], "service_role")).filter((p) => p.bucket === "documents");
  const counts = (await as(null, "select public.delete_account_rows($1) as r", [ME], "service_role"))[0].r;
  return [paths.some((p) => p.path === firstPath) && counts.documents > 0 && counts.document_versions > 0 && counts.opportunity_documents > 0, JSON.stringify({ paths: paths.length, counts })];
});

await check("the demo reset, one table per transaction, gets past documents ↔ versions", async () => {
  const id = uuid();
  const p = `${OTHER}/${id}/${uuid()}`;
  await upload(OTHER, p);
  const made = await r(OTHER, "public.create_document('resume', 'Theirs too', $1, $2, 'x.pdf')", [id, p]);
  await r(OTHER, "public.link_document_version($1, $2)", [otherApp.id, made.version.id]);
  const deleted = await resetDemoUser({
    deleteRows: async (table, { user_id }) => (await as(null, `with d as (delete from public.${table} where user_id = $1 returning 1) select count(*)::int as n from d`, [user_id], "service_role"))[0].n,
  }, OTHER);
  return [deleted.documents === 2 && deleted.document_versions === 1 && deleted.opportunity_documents === 1, JSON.stringify(deleted)];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
