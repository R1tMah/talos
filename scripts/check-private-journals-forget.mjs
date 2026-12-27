// Checks 20261226231947_private_journals_forget_history on a local copy of the schema: no
// production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-private-journals-forget.mjs
//
// An account with journal entries, a Season, deleted rows, connector source text and Chat log
// rows written before private journals, then turned on and encrypted: forgetting refuses until the
// text is encrypted (deleted rows included, which the device seals in place); then every readable
// copy in the caller's Undo history and Chat log is gone, envelopes are untouched, content ideas,
// non-journal Chat messages and the other user are untouched, it runs once, and Undo of an erased
// action refuses (never restoring an empty entry) while Undo of a later encrypted edit still
// works. Exits 1 if any check fails.

import { applyMigrations, openLocalDb } from "./db-local/localDb.mjs";

const MIGRATION = "20261226231947_private_journals_forget_history.sql";
const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OTHER = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";
const TODAY = "2026-12-26";
const ENV = (c) => `talos-private:v1:sym:${c.repeat(40)}`;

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
const su = async (sql, params = []) => (await db.query(sql, params)).rows;

// ---- Before the migration: an account with plain text everywhere ---------------------------
await applyMigrations(db, { to: MIGRATION });
await su("insert into auth.users (id, email) values ($1, 'me@example.com'), ($2, 'other@example.com')", [ME, OTHER]);
const entry = await r(ME, "public.add_note('personal', $1, 'secret entry')", [TODAY]);
const gone = await r(ME, "public.add_note('journal', $1, 'secret deleted entry')", [TODAY]);
await r(ME, "public.delete_note($1)", [gone.row.id]);
const idea = await r(ME, "public.add_note('content', $1, 'a content idea')", [TODAY]);
const season = await r(ME, "public.add_season('Winter', 'secret plan')");
const update = await r(ME, "public.add_season_note($1, $2, null, 'secret update')", [season.row.id, TODAY]);
const goneUpdate = await r(ME, "public.add_season_note($1, $2, null, 'secret deleted update')", [season.row.id, TODAY]);
await r(ME, "public.delete_season_note($1)", [goneUpdate.row.id]);
await su("update public.actions set source_text = 'connector: secret words' where id = $1", [entry.action_id]);
await su("update public.actions set source_text = 'connector: a content idea' where id = $1", [idea.action_id]);
const otherEntry = await r(OTHER, "public.add_note('personal', $1, 'other secret')", [TODAY]);

const msg = async (sub, client, row) => (await one(sub,
  "insert into public.message_log (client_msg_id, text, route, tab, tool_calls, response) values ($1, $2, $3, $4, $5, $6) returning id",
  [client, row.text, row.route ?? "rule", row.tab ?? null, JSON.stringify(row.calls ?? []), JSON.stringify({ cards: row.cards ?? [] })])).id;
const saved = (label, actionId) => ({ kind: "saved", label, actionId });
const m = {
  prefix: await msg(ME, "c1", { text: "journal: secret chat", calls: [{ name: "add_note", input: { kind: "journal", text: null } }], cards: [saved("Work journal: secret chat", entry.action_id)] }),
  spend: await msg(ME, "c2", { text: "spent $5 on lunch", route: "model", calls: [{ name: "log_spending", input: { amount: 5 } }], cards: [saved("Spending $5", null)] }),
  eod: await msg(ME, "c3", { text: "EOD\nPersonal journal: secret eod\nSpending: $3", route: "eod" }),
  chip: await msg(ME, "c4", { text: "secret via chip", tab: "personal" }),
  custom: await msg(ME, "c5", { text: "Dreams: secret custom", calls: [{ name: "add_note", input: { kind: "Dreams", text: null } }], cards: [{ kind: "confirm", title: "Save?", changes: [], proposalId: "x" }] }),
  oneShot: await msg(ME, "c6", { text: "EOD: secret one-shot day, spent 4", route: "eod" }),
  card: await msg(ME, "c7", { text: "secret card only", route: "model", cards: [saved("Personal journal: secret card only", entry.action_id)] }),
  content: await msg(ME, "c8", { text: "content idea: a video", calls: [{ name: "add_note", input: { kind: "content", text: null } }] }),
};
const otherMsg = await msg(OTHER, "o1", { text: "journal: other secret", calls: [{ name: "add_note", input: { kind: "journal", text: null } }] });
await as(ME, "insert into public.message_followups (message_id, cards) values ($1, $2)", [m.prefix, JSON.stringify([saved("Work journal: secret followup", null)])]);
const proposal = async (sub, message, tool, args) => (await one(sub,
  "insert into public.pending_proposals (message_id, tool, args) values ($1, $2, $3) returning id", [message, tool, JSON.stringify(args)])).id;
const p = {
  custom: await proposal(ME, m.custom, "add_note", { kind: "custom", body: "secret custom", date: TODAY }),
  oneShot: await proposal(ME, m.oneShot, "save_eod", { date: TODAY, notes: [{ kind: "personal", body: "secret one-shot day" }], spending: [] }),
  content: await proposal(ME, m.content, "add_note", { kind: "content", body: "a video", date: TODAY }),
};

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
const turnOn = (sub, cred) => r(sub, "public.turn_on_private_journals('cHVi', 'cHJpdg', 'cmVj', 'Y29weQ', $1, 'c2FsdA', 'd3JhcA')", [cred]);
const forget = (sub) => r(sub, "public.forget_private_journal_history()");
const seal = (sub, table, id, text, title = null) => r(sub, "public.seal_deleted_private_text($1, $2, $3, $4)", [table, id, text, title]);
/** Every place a user's readable copies could be, as one string. */
const everything = async (uid) => JSON.stringify(await su(
  `select (select jsonb_agg(jsonb_build_object('b', before, 'a', after, 's', source_text)) from public.actions where user_id = $1) a,
          (select jsonb_agg(jsonb_build_object('t', text, 'c', tool_calls, 'r', response)) from public.message_log where user_id = $1) m,
          (select jsonb_agg(cards) from public.message_followups where user_id = $1) f,
          (select jsonb_agg(args) from public.pending_proposals where user_id = $1) p,
          (select jsonb_agg(jsonb_build_object('b', body, 't', title)) from public.notes where user_id = $1) n,
          (select jsonb_agg(plan) from public.seasons where user_id = $1) s,
          (select jsonb_agg(body) from public.season_notes where user_id = $1) u`, [uid]));

await check("with the mode off, or before the text is encrypted, nothing is forgotten", async () => {
  const off = await forget(ME);
  await turnOn(ME, "cred-me");
  const early = await forget(ME);
  return [off.status === "not_found" && early.status === "not_encrypted" && (await everything(ME)).includes("secret entry"), JSON.stringify({ off, early })];
});

// The device re-saves the live text encrypted (encryptExisting), then marks it finished.
await r(ME, "public.set_note_body($1, $2)", [entry.row.id, ENV("A")]);
await r(ME, "public.update_season($1, 'Winter', $2)", [season.row.id, ENV("B")]);
await r(ME, "public.update_season_note($1, $2, null, $3)", [update.row.id, TODAY, ENV("C")]);
await r(ME, "public.finish_private_journal_encryption()");

await check("deleted rows still readable hold it back, with a count", async () => {
  const out = await forget(ME);
  const keys = await one(ME, "select history_forgotten_at from public.private_journal_keys");
  return [out.status === "readable_left" && out.count === 2 && keys.history_forgotten_at === null, JSON.stringify({ out, keys })];
});

await check("sealing a deleted row takes only envelopes, only deleted rows, only the caller's", async () => {
  const plain = await seal(ME, "notes", gone.row.id, "still readable");
  const nothing = await seal(ME, "notes", gone.row.id, null, null);
  const live = await seal(ME, "notes", entry.row.id, ENV("D"));
  const titleOnSeason = await seal(ME, "seasons", season.row.id, ENV("D"), ENV("D"));
  const ideaRow = await r(ME, "public.delete_note($1)", [idea.row.id]);
  const notJournal = await seal(ME, "notes", idea.row.id, ENV("D"));
  await turnOn(OTHER, "cred-other");
  const theirs = await seal(OTHER, "notes", gone.row.id, ENV("D"));
  const after = await one(ME, "select body from public.notes where id = $1", [gone.row.id]);
  const ideaBody = await one(ME, "select body from public.notes where id = $1", [idea.row.id]);
  return [plain.status === "invalid" && nothing.status === "invalid" && live.status === "not_found" && titleOnSeason.status === "invalid"
    && ideaRow.status === "saved" && notJournal.status === "not_found" && theirs.status === "not_found"
    && after.body === "secret deleted entry" && ideaBody.body === "a content idea",
  JSON.stringify({ plain, nothing, live, titleOnSeason, notJournal, theirs, after, ideaBody })];
});

await check("the device seals the deleted entry and update in place, unlogged", async () => {
  const before = (await su("select count(*)::int n from public.actions where user_id = $1", [ME]))[0].n;
  const a = await seal(ME, "notes", gone.row.id, ENV("E"));
  const b = await seal(ME, "season_notes", goneUpdate.row.id, ENV("F"));
  const after = (await su("select count(*)::int n from public.actions where user_id = $1", [ME]))[0].n;
  const rows = await su("select (select body from public.notes where id = $1) n, (select body from public.season_notes where id = $2) u", [gone.row.id, goneUpdate.row.id]);
  return [a.status === "saved" && b.status === "saved" && before === after && rows[0].n === ENV("E") && rows[0].u === ENV("F"), JSON.stringify({ a, b, before, after, rows })];
});

let forgot;
await check("forgetting erases every readable journal and Season copy the caller has", async () => {
  forgot = await forget(ME);
  const all = await everything(ME);
  return [forgot.status === "saved" && !/secret/.test(all), JSON.stringify({ forgot, leftover: all.match(/.{0,60}secret.{0,60}/g) })];
});

await check("envelopes in the history are untouched", async () => {
  const resave = await one(ME, "select before, after from public.actions where row_id = $1 and after->>'body' = $2", [entry.row.id, ENV("A")]);
  const plan = await one(ME, "select after from public.actions where row_id = $1 and after->>'plan' = $2", [season.row.id, ENV("B")]);
  return [resave && resave.before.body === null && resave.before.kind === "personal" && resave.after.private_erased === true && plan,
    JSON.stringify({ resave, plan })];
});

await check("content ideas and non-journal Chat messages are untouched", async () => {
  const ideaActs = await su("select before, after, source_text from public.actions where row_id = $1 order by created_at", [idea.row.id]);
  const msgs = await su("select client_msg_id, text from public.message_log where id = any($1) order by client_msg_id", [[m.spend, m.content]]);
  const prop = await one(ME, "select args, used_at from public.pending_proposals where id = $1", [p.content]);
  return [ideaActs.length === 2 && ideaActs.every((a) => a.after.body === "a content idea" && !("private_erased" in a.after)) && ideaActs[0].source_text === "connector: a content idea"
    && msgs[0].text === "spent $5 on lunch" && msgs[1].text === "content idea: a video" && prop.args.body === "a video" && prop.used_at === null,
  JSON.stringify({ ideaActs, msgs, prop })];
});

await check("each journal Chat message is erased: prefix, chip, custom journal, end of day (both kinds), card only", async () => {
  const ids = [m.prefix, m.eod, m.chip, m.custom, m.oneShot, m.card];
  const rows = await su("select text, tool_calls, response from public.message_log where id = any($1)", [ids]);
  const follow = await one(ME, "select cards from public.message_followups where message_id = $1", [m.prefix]);
  const props = await su("select args, used_at from public.pending_proposals where id = any($1)", [[p.custom, p.oneShot]]);
  return [rows.length === 6 && rows.every((x) => x.text === "" && x.tool_calls === null && x.response.private_erased === true)
    && follow.cards.length === 0 && props.every((x) => Object.keys(x.args).length === 0 && x.used_at) && forgot.messages === 6,
  JSON.stringify({ rows, follow, props, forgot })];
});

await check("the other user's text is untouched", async () => {
  const acts = await su("select after from public.actions where row_id = $1", [otherEntry.row.id]);
  const theirs = await forget(OTHER);
  const row = await one(OTHER, "select text from public.message_log where id = $1", [otherMsg]);
  return [acts.length === 1 && acts[0].after.body === "other secret" && !("private_erased" in acts[0].after) && row.text === "journal: other secret" && theirs.status === "not_encrypted" && otherEntry.status === "saved",
    JSON.stringify({ acts, theirs, row })];
});

await check("it runs once", async () => {
  const again = await forget(ME);
  const keys = await one(ME, "select history_forgotten_at from public.private_journal_keys");
  return [again.status === "already_done" && keys.history_forgotten_at, JSON.stringify({ again, keys })];
});

await check("Undo of an erased action refuses, saying so, and leaves the entry as it is", async () => {
  const resave = await one(ME, "select id from public.actions where row_id = $1 and after->>'body' = $2", [entry.row.id, ENV("A")]);
  const out = await r(ME, "public.undo_action($1)", [resave.id]);
  const row = await one(ME, "select body from public.notes where id = $1", [entry.row.id]);
  const deleted = await one(ME, "select id from public.actions where row_id = $1 and after->>'deleted_at' is not null", [gone.row.id]);
  const undelete = await r(ME, "public.undo_action($1)", [deleted.id]);
  const goneRow = await one(ME, "select body, deleted_at from public.notes where id = $1", [gone.row.id]);
  return [out.status === "conflict" && out.action.after.private_erased === true
    && row.body === ENV("A") && undelete.status === "conflict" && goneRow.deleted_at && goneRow.body === ENV("E"),
  JSON.stringify({ out: out.status, row, undelete: undelete.status, goneRow })];
});

await check("Undo of an encrypted edit made afterwards still works", async () => {
  const edit = await r(ME, "public.set_note_body($1, $2)", [entry.row.id, ENV("G")]);
  const undo = await r(ME, "public.undo_action($1)", [edit.action_id]);
  const row = await one(ME, "select body from public.notes where id = $1", [entry.row.id]);
  return [undo.status === "done" && row.body === ENV("A"), JSON.stringify({ undo, row })];
});

await check("anon can't call either function", async () => {
  const a = await fails(null, "select public.forget_private_journal_history()", [], "anon");
  const b = await fails(null, "select public.seal_deleted_private_text('notes', gen_random_uuid(), 'x')", [], "anon");
  return [a && b, JSON.stringify({ a, b })];
});

let failed = 0;
for (const x of results) {
  console.log(`${x.ok ? "ok  " : "FAIL"} ${x.id}${x.ok ? "" : `\n     ${x.detail}`}`);
  if (!x.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
