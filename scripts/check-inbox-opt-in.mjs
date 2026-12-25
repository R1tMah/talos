// 9G-04 (20261225120000_inbox_opt_in_review): on a local copy of the schema, no production access.
//
//   PGLITE_DIR=/path/outside/repo node scripts/check-inbox-opt-in.mjs
//
// Checks that a new account's scan is enabled by default but not opted in; that set_inbox_scan
// turns it on for the caller only, restarting the window, and off again clearing the opt-in; that
// a user can edit their own pending update's organization, role and kind, never another user's,
// never its message or application; and that apply_inbox_update still applies an edited one.

import assert from "node:assert/strict";
import { localDb } from "./db-local/localDb.mjs";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const db = await localDb();
async function as(sub, fn) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
    return fn(tx);
  });
}
const one = async (sub, sql, params = []) => (await as(sub, (tx) => tx.query(sql, params))).rows[0];
const fails = (sub, sql, params = []) => as(sub, (tx) => tx.query(sql, params)).then(() => null, (e) => e.code ?? e.message);

try {
  for (const [id, email] of [[A, "a@example.org"], [B, "b@example.org"]]) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
    await db.query("select public.provision_user($1)", [id]);
  }
  await db.query("update public.inbox_scan set started_at = '2026-01-01', last_scanned_at = '2026-06-01' where user_id = $1", [A]);

  // A fresh account: enabled by the old default, but nobody said yes.
  const fresh = await one(A, "select enabled, opted_in_at from public.inbox_scan");
  assert.equal(fresh.enabled, true);
  assert.equal(fresh.opted_in_at, null);

  // On: for A only, window restarted now.
  const on = (await one(A, "select public.set_inbox_scan(true) as r")).r;
  assert.equal(on.status, "saved");
  const a = await one(A, "select enabled, opted_in_at, started_at > '2026-06-02' as restarted from public.inbox_scan");
  assert.equal(a.enabled, true);
  assert.notEqual(a.opted_in_at, null);
  assert.equal(a.restarted, true);
  assert.equal((await db.query("select opted_in_at from public.inbox_scan where user_id = $1", [B])).rows[0].opted_in_at, null);

  // Off: opt-in cleared, so turning it on is a fresh yes.
  await one(A, "select public.set_inbox_scan(false) as r");
  const off = await one(A, "select enabled, opted_in_at from public.inbox_scan");
  assert.equal(off.enabled, false);
  assert.equal(off.opted_in_at, null);
  assert.equal((await one(A, "select public.set_inbox_scan(null) as r")).r.status, "invalid");

  // A pending update for each user, as the scan writes them (service role, naming the user).
  for (const [user, msg] of [[A, "ma"], [B, "mb"]]) {
    await db.query("insert into public.inbox_messages (user_id, message_id, kind) values ($1, $2, 'oa_invite')", [user, msg]);
    await db.query(
      "insert into public.pending_inbox_updates (user_id, message_id, kind, company, role, email_date, proposed_status) values ($1, $2, 'oa_invite', 'St Marys', null, '2026-12-20', 'OA Stage')",
      [user, msg],
    );
  }
  const mine = (await one(A, "select id from public.pending_inbox_updates")).id;
  const theirs = (await db.query("select id from public.pending_inbox_updates where user_id = $1", [B])).rows[0].id;

  // Edit: own row, the four columns; another user's row isn't visible to update.
  await one(A, "update public.pending_inbox_updates set company = 'St. Mary''s Medical Center', role = 'Registered Nurse', kind = 'interview_invite', proposed_status = 'Interview' where id = $1", [mine]);
  await one(A, "update public.pending_inbox_updates set company = 'Hijacked' where id = $1", [theirs]);
  assert.equal((await db.query("select company from public.pending_inbox_updates where id = $1", [theirs])).rows[0].company, "St Marys");
  assert.equal(await fails(A, "update public.pending_inbox_updates set message_id = 'mb' where id = $1", [mine]), "42501");
  assert.equal(await fails(A, "update public.pending_inbox_updates set application_id = gen_random_uuid() where id = $1", [mine]), "42501");
  assert.equal(await fails(A, "update public.pending_inbox_updates set kind = 'offer' where id = $1", [mine]), "23514");

  // Yes applies the edited values: a new application and an interview callback, both undoable actions.
  const applied = (await one(A, "select public.apply_inbox_update($1) as r", [mine])).r;
  assert.equal(applied.status, "saved");
  const app = await one(A, "select company, position, status from public.applications");
  assert.deepEqual(app, { company: "St. Mary's Medical Center", position: "Registered Nurse", status: "Interview" });
  assert.ok(applied.application.action_id && applied.callback.action_id);
  assert.equal((await one(A, "select count(*)::int as n from public.pending_inbox_updates")).n, 0);

  console.log("Inbox opt-in and edit passed");
} finally {
  await db.close();
}
