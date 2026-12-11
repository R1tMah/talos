// Checks multi-user phase 3 on a local copy of the schema: no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-user-storage.mjs
//
// The sibling of check-user-isolation.mjs, for phase 3 (20261212100000_user_storage,
// 20261212110000_user_features, 20261212120000_inbox_messages_per_user): storage folders per
// user, the owner's old-path files, the per-user feature switches, and inbox_messages keyed
// per user. Storage is stubbed (scripts/db-local/stubs.sql): the policies run, object bytes
// don't exist, so an "upload" is an insert into storage.objects. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const FEATURES = "20261212110000_user_features.sql";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const EXISTING = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e"; // signed up before phase 3
const OTHER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b"; // signs up after
const DAY = "2026-12-01";
const uuid = () => crypto.randomUUID();

const db = await openLocalDb();
await applyMigrations(db, { to: FEATURES });
await db.query("insert into auth.users (id, email) values ($1, 'existing@example.com')", [EXISTING]);
await applyMigrations(db, { from: FEATURES });
await db.query("insert into auth.users (id, email) values ($1, 'second@example.com')", [OTHER]);
// The crons' pings return null without these.
await db.query("insert into vault.decrypted_secrets values ('watch_refresh_url', 'https://x/api/watch/refresh'), ('watch_cron_secret', 's')");

// Runs fn in its own transaction as a signed-in user, the service role for one (role
// service_role), or the bare service key (sub null).
async function as(sub, fn, role = sub ? "authenticated" : "service_role") {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = [], role) => (await as(sub, (tx) => tx.query(sql, params), role)).rows[0];
const fails = (sub, sql, params = [], role) => as(sub, (tx) => tx.query(sql, params), role).then(() => null, (e) => e.code ?? e.message);

const results = [];
async function check(id, fn) {
  try {
    const [ok, detail] = await fn();
    results.push({ id, ok: !!ok, detail });
  } catch (e) {
    results.push({ id, ok: false, detail: `threw ${e.code ?? ""} ${e.message}` });
  }
}

// ---- Fixtures -------------------------------------------------------------------------------
// An application each, and the files the owner had before phase 3, at old paths, written as
// they were then (no user folder). Objects go in as the database owner: the stub has no API.
const app = async (user, company) => (await db.query(
  "insert into public.applications (user_id, company, position, applied_date, status) values ($1, $2, 'SWE', $3, 'Applied') returning id", [user, company, DAY])).rows[0].id;
const ownerApp = await app(OWNER, "Globex");
const otherApp = await app(OTHER, "Initech");
const object = (bucket, name, mime, ageHours = 0) => db.query(
  "insert into storage.objects (bucket_id, name, metadata, created_at) values ($1, $2, $3, now() - make_interval(hours => $4))",
  [bucket, name, { size: 1000, mimetype: mime }, ageHours]);

const legacyResume = `${ownerApp}/${uuid()}.pdf`;
await object("resumes", legacyResume, "application/pdf", 48);
await db.query("insert into public.application_resumes (user_id, application_id, pdf_path, pdf_name, pdf_bytes) values ($1, $2, $3, 'r.pdf', 1000)", [OWNER, ownerApp, legacyResume]);
const legacyAttachment = `${ownerApp}/${uuid()}`;
await object("job-attachments", legacyAttachment, "application/pdf", 48);
await db.query("insert into public.job_attachments (user_id, application_id, kind, label, file_path, file_name, file_type, file_bytes) values ($1, $2, 'file', 'f', $3, 'f.pdf', 'application/pdf', 1000)", [OWNER, ownerApp, legacyAttachment]);
// An open letter of the owner's with a picture at the old path.
const ownerLetter = uuid();
const legacyPicture = `${ownerLetter}/a.jpg`;
await object("letter-pictures", legacyPicture, "image/jpeg");
await db.query("insert into public.future_letters (id, user_id, body, deliver_at, written_at, opened_at) values ($1, $2, $3, now() - interval '1 day', now() - interval '2 days', now())",
  [ownerLetter, OWNER, `Hi\n[[picture:${legacyPicture}]]`]);

const sees = async (sub, bucket, name) => (await one(sub, "select count(*)::int as n from storage.objects where bucket_id = $1 and name = $2", [bucket, name])).n === 1;
const upload = (sub, bucket, name, mime) => fails(sub, "insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)", [bucket, name, { size: 1000, mimetype: mime }]);
const remove = async (sub, bucket, name) => (await one(sub, "with d as (delete from storage.objects where bucket_id = $1 and name = $2 returning 1) select count(*)::int as n from d", [bucket, name])).n;

// ---- Resumes ------------------------------------------------------------------------------
await check("owner still reads their old-path resume", async () => [await sees(OWNER, "resumes", legacyResume)]);
await check("second user can't read the owner's old-path resume", async () => [!(await sees(OTHER, "resumes", legacyResume))]);
const otherResume = `${OTHER}/${otherApp}/${uuid()}.pdf`;
await check("second user uploads a resume into their own folder", async () => [(await upload(OTHER, "resumes", otherResume, "application/pdf")) === null]);
await check("second user can't upload into the owner's folder", async () => [(await upload(OTHER, "resumes", `${OWNER}/${otherApp}/${uuid()}.pdf`, "application/pdf")) === "42501"]);
await check("no one can upload at an old path any more", async () => [(await upload(OTHER, "resumes", `${otherApp}/${uuid()}.pdf`, "application/pdf")) === "42501"
  && (await upload(OWNER, "resumes", `${ownerApp}/${uuid()}.pdf`, "application/pdf")) === "42501"]);
await check("second user reads their own resume", async () => [await sees(OTHER, "resumes", otherResume)]);
await check("the owner can't read the second user's resume", async () => [!(await sees(OWNER, "resumes", otherResume))]);
const ownerResume = `${OWNER}/${ownerApp}/${uuid()}.pdf`;
await check("the owner uploads into their own folder", async () => [(await upload(OWNER, "resumes", ownerResume, "application/pdf")) === null]);
await check("second user can't read the owner's new-path resume", async () => [!(await sees(OTHER, "resumes", ownerResume))]);
await check("attach_resume_pdf takes the caller's own folder", async () => {
  const r = (await one(OTHER, "select public.attach_resume_pdf($1, null, $2) as r", [otherApp, otherResume])).r;
  return [r.status === "saved" && r.row.user_id === OTHER, JSON.stringify(r)];
});
await check("attach_resume_pdf refuses an old-shape path", async () => {
  const r = (await one(OWNER, "select public.attach_resume_pdf($1, null, $2) as r", [ownerApp, `${ownerApp}/${uuid()}.pdf`])).r;
  return [r.status === "invalid", JSON.stringify(r)];
});
await check("attach_resume_pdf refuses someone else's folder", async () => {
  const r = (await one(OTHER, "select public.attach_resume_pdf($1, null, $2) as r", [otherApp, `${OWNER}/${otherApp}/${uuid()}.pdf`])).r;
  return [r.status === "invalid", JSON.stringify(r)];
});
// Orphans over a day old: each user's purge lists and deletes only their own.
const otherOrphan = `${OTHER}/${otherApp}/${uuid()}.pdf`;
const ownerOrphan = `${OWNER}/${ownerApp}/${uuid()}.pdf`;
await object("resumes", otherOrphan, "application/pdf", 48);
await object("resumes", ownerOrphan, "application/pdf", 48);
await check("resume_orphan_paths lists only the caller's orphans", async () => {
  const mine = (await as(OTHER, (tx) => tx.query("select p from public.resume_orphan_paths() p"))).rows.map((r) => r.p);
  return [mine.length === 1 && mine[0] === otherOrphan, JSON.stringify(mine)];
});
await check("second user can't delete the owner's orphan", async () => [(await remove(OTHER, "resumes", ownerOrphan)) === 0]);
await check("second user deletes their own orphan", async () => [(await remove(OTHER, "resumes", otherOrphan)) === 1]);
await check("no one deletes a live resume's file", async () => [(await remove(OTHER, "resumes", otherResume)) === 0 && (await remove(OWNER, "resumes", legacyResume)) === 0]);
await db.query("update public.application_resumes set deleted_at = now(), pdf_purged_at = now() where pdf_path = $1", [legacyResume]);
await check("second user can't delete the owner's purged old-path file", async () => [(await remove(OTHER, "resumes", legacyResume)) === 0]);
await check("the owner deletes their purged old-path file", async () => [(await remove(OWNER, "resumes", legacyResume)) === 1]);

// ---- Job attachments ----------------------------------------------------------------------
await check("owner still reads their old-path attachment", async () => [await sees(OWNER, "job-attachments", legacyAttachment)]);
await check("second user can't read the owner's old-path attachment", async () => [!(await sees(OTHER, "job-attachments", legacyAttachment))]);
const otherAttachment = `${OTHER}/${otherApp}/${uuid()}`;
await check("second user uploads an attachment into their own folder", async () => [(await upload(OTHER, "job-attachments", otherAttachment, "application/pdf")) === null]);
await check("second user can't upload an attachment elsewhere", async () => [(await upload(OTHER, "job-attachments", `${OWNER}/${otherApp}/${uuid()}`, "application/pdf")) === "42501"
  && (await upload(OTHER, "job-attachments", `${otherApp}/${uuid()}`, "application/pdf")) === "42501"]);
await check("the owner can't read the second user's attachment", async () => [!(await sees(OWNER, "job-attachments", otherAttachment))]);
await check("attach_job_file takes the caller's own folder", async () => {
  const r = (await one(OTHER, "select public.attach_job_file($1, null, $2, 'f.pdf') as r", [otherApp, otherAttachment])).r;
  return [r.status === "saved" && r.row.user_id === OTHER, JSON.stringify(r)];
});
await check("attach_job_file refuses an old-shape path", async () => {
  const r = (await one(OTHER, "select public.attach_job_file($1, null, $2, 'f.pdf') as r", [otherApp, `${otherApp}/${uuid()}`])).r;
  return [r.status === "invalid", JSON.stringify(r)];
});

// ---- Letter pictures ----------------------------------------------------------------------
await check("owner still reads their open letter's old-path picture", async () => [await sees(OWNER, "letter-pictures", legacyPicture)]);
await check("second user can't read the owner's old-path picture", async () => [!(await sees(OTHER, "letter-pictures", legacyPicture))]);
const otherLetter = uuid();
const otherPicture = `${OTHER}/${otherLetter}/b.jpg`;
await check("second user uploads a picture for a new letter into their own folder", async () => [(await upload(OTHER, "letter-pictures", otherPicture, "image/jpeg")) === null]);
await check("second user can't upload a picture elsewhere", async () => [(await upload(OTHER, "letter-pictures", `${OWNER}/${otherLetter}/c.jpg`, "image/jpeg")) === "42501"
  && (await upload(OTHER, "letter-pictures", `${otherLetter}/c.jpg`, "image/jpeg")) === "42501"]);
await one(OTHER, "insert into public.future_letters (id, body, deliver_at, written_at) values ($1, $2, now() + interval '1 day', now())", [otherLetter, `[[picture:${otherPicture}]]`]);
await check("a sealed letter's picture is unreadable, even to its writer", async () => [!(await sees(OTHER, "letter-pictures", otherPicture))]);
await check("letter_picture_counts counts a new-path marker", async () => {
  const rows = (await as(OTHER, (tx) => tx.query("select id, n from public.letter_picture_counts()"))).rows;
  return [rows.length === 1 && rows[0].id === otherLetter && rows[0].n === 1, JSON.stringify(rows)];
});
await db.query("update public.future_letters set opened_at = now() where id = $1", [otherLetter]);
await check("once open, its writer reads it", async () => [await sees(OTHER, "letter-pictures", otherPicture)]);
await check("the owner can't read the second user's open letter's picture", async () => [!(await sees(OWNER, "letter-pictures", otherPicture))]);
await check("no one adds a picture to an open letter", async () => [(await upload(OTHER, "letter-pictures", `${OTHER}/${otherLetter}/d.jpg`, "image/jpeg")) === "42501"]);
const ownerSealed = uuid();
await db.query("insert into public.future_letters (id, user_id, body, deliver_at, written_at) values ($1, $2, $3, now() + interval '1 day', now())",
  [ownerSealed, OWNER, `[[picture:${ownerSealed}/x.jpg]]\n[[picture:${OWNER}/${ownerSealed}/y.jpg]]\n[[picture:${OTHER}/${ownerSealed}/z.jpg]]`]);
await check("letter_picture_counts counts both shapes, and only the writer's own folder", async () => {
  const rows = (await as(OWNER, (tx) => tx.query("select id, n from public.letter_picture_counts()"))).rows;
  return [rows.length === 1 && rows[0].n === 2, JSON.stringify(rows)];
});

// ---- Switches -----------------------------------------------------------------------------
const switches = async (sub) => Object.fromEntries((await as(sub, (tx) => tx.query("select feature, enabled from public.user_features"))).rows.map((r) => [r.feature, r.enabled]));
const ALL = ["google", "plaid", "portfolio", "custom_tools"];
await check("the owner has every switch on", async () => { const s = await switches(OWNER); return [ALL.every((f) => s[f] === true), JSON.stringify(s)]; });
await check("a user from before phase 3 has every switch off", async () => { const s = await switches(EXISTING); return [ALL.every((f) => s[f] === false), JSON.stringify(s)]; });
await check("a new user has every switch off", async () => { const s = await switches(OTHER); return [ALL.every((f) => s[f] === false), JSON.stringify(s)]; });
await check("a user sees only their own switches", async () => [(await one(OTHER, "select count(*)::int as n from public.user_features where user_id <> $1", [OTHER])).n === 0]);
await check("a user can't turn on an owner-only switch", async () => {
  const r = (await one(OTHER, "select public.set_feature('portfolio', true) as r")).r;
  const t = (await one(OTHER, "select public.set_feature('custom_tools', true) as r")).r;
  return [r.status === "refused" && t.status === "refused" && (await switches(OTHER)).portfolio === false, JSON.stringify([r, t])];
});
await check("not even the service key turns on an owner-only switch for someone else", async () => [
  (await fails(null, "update public.user_features set enabled = true where user_id = $1 and feature = 'portfolio'", [OTHER])) === "42501"]);
await check("a user can't write their switches directly", async () => [(await fails(OTHER, "update public.user_features set enabled = true where feature = 'google'")) === "42501"]);
await check("a user turns Google on and off themselves", async () => {
  const on = (await one(OTHER, "select public.set_feature('google', true) as r")).r;
  const read = (await one(OTHER, "select public.feature_on('google') as on")).on;
  const off = (await one(OTHER, "select public.set_feature('google', false) as r")).r;
  return [on.enabled === true && read === true && off.enabled === false && (await one(OTHER, "select public.feature_on('google') as on")).on === false];
});
await check("an unknown feature is invalid", async () => [(await one(OTHER, "select public.set_feature('nope', true) as r")).r.status === "invalid"]);
await check("the owner can turn an owner-only switch off and on", async () => [
  (await one(OWNER, "select public.set_feature('portfolio', false) as r")).r.enabled === false
  && (await one(OWNER, "select public.set_feature('portfolio', true) as r")).r.enabled === true]);
await check("provisioning again changes no switch", async () => {
  await one(OWNER, "select public.set_feature('plaid', false)");
  await db.query("select public.provision_user($1)", [OWNER]);
  const s = await switches(OWNER);
  await one(OWNER, "select public.set_feature('plaid', true)");
  return [s.plaid === false && s.google === true, JSON.stringify(s)];
});

await db.query("insert into public.google_auth (user_id, email, scope, refresh_token) values ($1, 'o@x', 's', 't'), ($2, 'b@x', 's', 't')", [OWNER, OTHER]);
await check("google_status: the owner, switch on, sees their account", async () => [(await as(OWNER, (tx) => tx.query("select * from public.google_status()"))).rows.length === 1]);
await check("google_status: connected, switch off, shows nothing", async () => [(await as(OTHER, (tx) => tx.query("select * from public.google_status()"))).rows.length === 0]);
await check("google_status: switch on, shows the user's own account only", async () => {
  await one(OTHER, "select public.set_feature('google', true)");
  const rows = (await as(OTHER, (tx) => tx.query("select email from public.google_status()"))).rows;
  await one(OTHER, "select public.set_feature('google', false)");
  return [rows.length === 1 && rows[0].email === "b@x", JSON.stringify(rows)];
});
await db.query("insert into public.plaid_items (user_id, item_id, access_token, env, kind) values ($1, 'i2', 'a', 'sandbox', 'checking')", [OTHER]);
await check("plaid_status: switch off, shows nothing", async () => [(await as(OTHER, (tx) => tx.query("select * from public.plaid_status()"))).rows.length === 0]);

await check("inbox_scan_tick: no ping for a scan whose user has Google off", async () => {
  await db.query("update public.inbox_scan set enabled = (user_id = $1)", [OTHER]);
  return [(await db.query("select public.inbox_scan_tick() as r")).rows[0].r === null];
});
await check("inbox_scan_tick: pings once that user turns Google on", async () => {
  await one(OTHER, "select public.set_feature('google', true)");
  const r = (await db.query("select public.inbox_scan_tick() as r")).rows[0].r;
  await one(OTHER, "select public.set_feature('google', false)");
  return [r !== null, String(r)];
});
await check("future_letters_tick: an opened, unemailed letter waits on its writer's Google", async () => {
  await db.query("update public.future_letters set emailed_at = now() where user_id = $1", [OWNER]);
  const off = (await db.query("select public.future_letters_tick() as r")).rows[0].r;
  await one(OTHER, "select public.set_feature('google', true)");
  const on = (await db.query("select public.future_letters_tick() as r")).rows[0].r;
  await one(OTHER, "select public.set_feature('google', false)");
  return [off === null && on !== null, `${off} ${on}`];
});

// ---- Chess username -------------------------------------------------------------------------
await check("the owner keeps their chess.com username", async () => [(await one(OWNER, "select chess_username from public.settings")).chess_username === "ChessM12326"]);
await check("a new user has none (chess off)", async () => [(await one(OTHER, "select chess_username from public.settings")).chess_username === null]);
await check("update_settings saves a chess username, and '' clears it", async () => {
  const a = (await one(OTHER, `select public.update_settings('{"chess_username": "magnus_c"}') as r`)).r;
  const b = (await one(OTHER, `select public.update_settings('{"chess_username": ""}') as r`)).r;
  return [a.row?.chess_username === "magnus_c" && b.row?.chess_username === null, JSON.stringify([a.status, b.status])];
});
await check("update_settings refuses a malformed username", async () => [(await one(OTHER, `select public.update_settings('{"chess_username": "a b"}') as r`)).r.status === "invalid"]);

// ---- inbox_messages per user ------------------------------------------------------------------
await check("two users' scans keep the same Gmail message id", async () => [
  (await fails(OWNER, "insert into public.inbox_messages (message_id, kind) values ('m1', 'irrelevant')", [], "service_role")) === null
  && (await fails(OTHER, "insert into public.inbox_messages (message_id, kind) values ('m1', 'rejection')", [], "service_role")) === null]);
await check("one user's scan still sees a message only once", async () => [(await fails(OTHER, "insert into public.inbox_messages (message_id, kind) values ('m1', 'irrelevant')", [], "service_role")) === "23505"]);
await check("a pending update points at its own user's message", async () => {
  await db.query("insert into public.inbox_messages (user_id, message_id, kind) values ($1, 'm2', 'rejection')", [OWNER]);
  const theirs = await fails(OTHER, "insert into public.pending_inbox_updates (message_id, kind, company, email_date, proposed_status) values ('m2', 'rejection', 'X', $1, 'Rejected')", [DAY], "service_role");
  const own = await fails(OTHER, "insert into public.pending_inbox_updates (message_id, kind, company, email_date, proposed_status) values ('m1', 'rejection', 'X', $1, 'Rejected')", [DAY], "service_role");
  return [theirs === "23503" && own === null, `${theirs} ${own}`];
});

// ---- Report -------------------------------------------------------------------------------
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}${!r.ok && r.detail ? `\n       ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
