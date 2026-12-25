// Loads a past recruiting cycle's callbacks (OAs, recruiter screens, interviews) into an account.
//
//   npm run import-callbacks -- ~/.talos/recruiting-2025-26.json                 # dry run, prod
//   npm run import-callbacks -- ~/.talos/recruiting-2025-26.json --staging       # dry run, staging
//   npm run import-callbacks -- <file> --apply [--staging] [--user <uuid>]
//
// The file: { cycle, note, callbacks: [{ company, kind: OA|Interview|Recruiter, date, score?,
// outcome?, debrief, notes: [...] }] }. Its text is the owner's own: it stays outside the repo,
// is saved byte for byte, and the script prints only companies, kinds and dates.
//
// Dry run by default: reads the account and prints what --apply would add, finish and skip.
// --apply writes as the user (a JWT signed with SUPABASE_JWT_SIGNING_KEY, as userClient does),
// through log_callback, set_debrief and add_callback_update (and link_interview_event to undo
// log_callback's link to this cycle's application at the same company), so RLS applies and every write
// has its actions row for Undo. A round already there (company ignoring case, kind, date) is
// skipped, or finished if an earlier run stopped part way, so re-running is always safe.
// The user is the owner unless --user names another. .env.local is prod: --apply there is the
// owner's call. Tested on PGlite by scripts/check-import-callbacks.mjs.

import { existsSync, readFileSync } from "node:fs";
import { parseArgs, parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { applyCallbackImport } from "./callbacks/applyCallbackImport.mjs";
import { existingRounds } from "./callbacks/existingRounds.mjs";
import { parseCallbackFile } from "./callbacks/parseCallbackFile.mjs";
import { planCallbackImport } from "./callbacks/planCallbackImport.mjs";
import { isStagingUrl } from "./lib/staging.mjs";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";

const die = (msg) => {
  console.error(msg);
  process.exit(2);
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { apply: { type: "boolean" }, staging: { type: "boolean" }, user: { type: "string" } },
});
if (positionals.length !== 1) die("usage: npm run import-callbacks -- <file.json> [--apply] [--staging] [--user <uuid>]");
const userId = values.user ?? OWNER;
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) die("--user must be a user id (uuid).");

let rounds;
try {
  rounds = parseCallbackFile(JSON.parse(readFileSync(positionals[0], "utf8")));
} catch (e) {
  die(e.message);
}

const envFile = new URL(values.staging ? "../.env.staging.local" : "../.env.local", import.meta.url).pathname;
if (!existsSync(envFile)) die(`Missing ${values.staging ? ".env.staging.local" : ".env.local"}.`);
// Read on its own: a value already in the environment must not point a staging run at prod.
const env = parseEnv(readFileSync(envFile, "utf8"));
const url = env.NEXT_PUBLIC_SUPABASE_URL;
if (!url || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_JWT_SIGNING_KEY) {
  die("The env file needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_JWT_SIGNING_KEY.");
}
if (!!values.staging !== isStagingUrl(url)) die(values.staging ? ".env.staging.local doesn't point at staging. Stopping." : ".env.local points at staging; use --staging. Stopping.");
const target = values.staging ? "staging" : "prod";

// mintAccessToken reads these two from the environment; set them from the chosen file.
process.env.NEXT_PUBLIC_SUPABASE_URL = url;
process.env.SUPABASE_JWT_SIGNING_KEY = env.SUPABASE_JWT_SIGNING_KEY;
const { mintAccessToken } = await import("../utils/supabase/mintAccessToken.ts");
const db = createClient(url, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  accessToken: async () => mintAccessToken(userId, "authenticated"),
  auth: { persistSession: false, autoRefreshToken: false },
});

async function readAll(table, columns) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).order("id").range(from, from + 999);
    if (error) die(`Reading ${table} failed: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

const [callbacks, updates, applications] = await Promise.all([
  readAll("callbacks", "id, company, kind, logical_date, debrief, deleted_at"),
  readAll("callback_updates", "callback_id, parent_id, body, created_at, deleted_at"),
  readAll("applications", "company, deleted_at"),
]);
const plan = planCallbackImport(rounds, existingRounds(callbacks, updates));

// log_callback links a new round to the account's application at that company when there's
// exactly one live one; the import unlinks it straight after (see applyCallbackImport).
const apps = new Map();
for (const a of applications) {
  if (a.deleted_at != null) continue;
  const k = String(a.company).trim().toLowerCase();
  apps.set(k, (apps.get(k) ?? 0) + 1);
}

const label = (r) => `${r.date}  ${r.kind.padEnd(9)}  ${r.company}`;
const count = (type) => plan.filter((s) => s.type === type).length;
console.log(`${target}, user ${userId}: ${callbacks.filter((c) => c.deleted_at == null).length} live callbacks now. The file has ${rounds.length}.`);
for (const s of plan) {
  const r = s.round;
  const links = s.type === "add" && apps.get(r.company.trim().toLowerCase()) === 1 ? "  (log_callback links it to this cycle's application at this company; unlinked right after)" : "";
  const extra = s.type === "add" ? `${r.notes.length ? `  +${r.notes.length} update${r.notes.length === 1 ? "" : "s"}` : ""}${links}`
    : s.type === "finish" ? `  ${s.debrief !== null ? "debrief, " : ""}+${s.notes.length} update${s.notes.length === 1 ? "" : "s"}`
    : s.type === "differs" ? `  (its ${s.reason} was changed in the app; left alone)` : "";
  console.log(`${{ add: "add   ", finish: "finish", skip: "skip  ", differs: "differs" }[s.type].padEnd(7)}  ${label(r)}${extra}`);
}
console.log(`\n${count("add")} to add, ${count("finish")} to finish, ${count("skip")} already there, ${count("differs")} there with changes (left alone).`);

if (!values.apply) {
  console.log("Dry run: nothing written. Add --apply to write.");
  process.exit(0);
}
if (!count("add") && !count("finish")) {
  console.log("Nothing to write.");
  process.exit(0);
}
try {
  const saved = await applyCallbackImport(plan, (name, args) => db.rpc(name, args).then(({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  }), console.log);
  console.log(`Saved ${saved.rounds} callbacks (${saved.unlinked} unlinked from an application), ${saved.debriefs} debriefs and ${saved.notes} updates on ${target}.`);
} catch (e) {
  const s = e.saved ?? { rounds: 0, unlinked: 0, debriefs: 0, notes: 0 };
  console.error(`Stopped: ${e.message}\nSaved before it: ${s.rounds} callbacks, ${s.debriefs} debriefs, ${s.notes} updates. Re-run to finish the rest.`);
  process.exit(1);
}
