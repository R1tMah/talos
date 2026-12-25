// READ-ONLY. Takes a before/after snapshot of a TALOS database and compares two of them, to prove
// a release lost or rewrote no one's rows or files. It only reads: PostgREST GETs (.select),
// which PostgREST runs in a READ ONLY transaction, and the Storage list API. It never inserts,
// updates, deletes, upserts, calls a function or touches a file, and tests/unit/snapshotCounts.test.ts
// fails if any code under scripts/snapshot does.
//
//   node scripts/snapshot-counts.mjs --env .env.staging.local --all --out before.json
//   node scripts/snapshot-counts.mjs --env .env.staging.local --user <uuid> --out before.json
//   node scripts/snapshot-counts.mjs --compare before.json after.json
//
// A snapshot holds, per user and per table (scripts/snapshot/snapshotTables.mjs: every
// recruiting table and every table Phase 9 touched), live and soft-deleted row counts and a hash
// of each row's stable reference (id, user_id, created_at, and a file's storage path), plus each
// user's stored files counted by bucket and hashed. No names, notes, bodies or file names.
// --compare prints what changed and exits 1 on a lost row, a changed reference, a row soft-deleted
// since, a missing table or a file gone. The env file needs NEXT_PUBLIC_SUPABASE_URL and
// SUPABASE_SECRET_KEY; it is read on its own, never merged with the environment. Nothing prints a key.
// Take both snapshots while nobody is writing: tables are read one after another.
//
// Tested on PGlite by scripts/check-snapshot-counts.mjs. Not run against staging or prod by builders.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv, parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { compareSnapshots } from "./snapshot/compareSnapshots.mjs";
import { supabaseReader } from "./snapshot/supabaseReader.mjs";
import { takeSnapshot } from "./snapshot/takeSnapshot.mjs";

const die = (msg) => {
  console.error(msg);
  process.exit(2);
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    env: { type: "string" },
    user: { type: "string" },
    all: { type: "boolean" },
    out: { type: "string" },
    compare: { type: "boolean" },
  },
});

if (values.compare) {
  if (positionals.length !== 2) die("--compare needs two snapshot files: before.json after.json");
  const [a, b] = positionals.map((f) => JSON.parse(readFileSync(f, "utf8")));
  const { ok, problems, notes } = compareSnapshots(a, b);
  for (const n of notes) console.log(`  ${n}`);
  for (const p of problems) console.log(`✗ ${p}`);
  console.log(ok ? "✓ Nothing lost or changed." : `✗ ${problems.length} problem(s).`);
  process.exit(ok ? 0 : 1);
}

if (!values.env || !existsSync(values.env)) die("--env must name an env file (e.g. .env.staging.local).");
if (!!values.all === !!values.user) die("Give --all or --user <uuid>.");
if (!values.out) die("--out must name the snapshot file to write.");
if (existsSync(values.out)) die(`${values.out} exists: snapshots are never overwritten.`);

const env = parseEnv(readFileSync(values.env, "utf8"));
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY;
if (!url || !key) die(`${values.env} needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.`);

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const snapshot = await takeSnapshot(supabaseReader(client, new URL(url).host), { user: values.user ?? null });
writeFileSync(values.out, `${JSON.stringify(snapshot, null, 1)}\n`, { flag: "wx" });

const users = new Set(Object.values(snapshot.tables).flatMap((t) => Object.keys(t.users ?? {})));
const missing = Object.entries(snapshot.tables).filter(([, t]) => t.missing).map(([n]) => n);
console.log(`Wrote ${values.out}: ${users.size} user(s), ${Object.keys(snapshot.tables).length} tables` +
  (missing.length ? ` (not in this database yet: ${missing.join(", ")})` : "") + ".");
