// Loads a past recruiting cycle (its applications, then its callbacks: OAs, recruiter screens,
// interviews) into an account.
//
//   npm run import-callbacks -- ~/.talos/recruiting-2025-26.json                 # dry run, prod
//   npm run import-callbacks -- ~/.talos/recruiting-2025-26.json --staging       # dry run, staging
//   npm run import-callbacks -- <file> --apply [--staging] [--user <uuid>]
//
// The file: { cycle, applications?: [{ key, company, position, applied_date, status,
// resume_name, ... }], callbacks: [{ company, kind: OA|Interview|Recruiter, date, score?,
// outcome?, debrief, notes: [...], application?: <key> }] }. Its text is the owner's own: it
// stays outside the repo, is saved byte for byte, and the script prints only companies, kinds,
// dates and keys.
//
// Dry run by default: reads the account and prints what --apply would add, finish and skip.
// --apply writes as the user (a JWT signed with SUPABASE_JWT_SIGNING_KEY, as userClient does),
// so RLS applies and every write has its actions row for Undo: applications through
// save_application (see applyApplicationImport for why not import_applications), then rounds
// through log_callback, set_debrief and add_callback_update, each linked to the application it
// names (or unlinked) with link_interview_event. Re-running is always safe: an application is
// there when the account has as many live ones with its company, position and day as the file
// has up to it; a round is there when one has its company (ignoring case), kind and date, and is
// finished if an earlier run stopped part way. The user is the owner unless --user names
// another. .env.local is prod: --apply there is the owner's call. Tested on PGlite by
// scripts/check-import-callbacks.mjs.

import { existsSync, readFileSync } from "node:fs";
import { parseArgs, parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { applyApplicationImport } from "./callbacks/applyApplicationImport.mjs";
import { applyCallbackImport } from "./callbacks/applyCallbackImport.mjs";
import { existingRounds } from "./callbacks/existingRounds.mjs";
import { NO_POSITION } from "./callbacks/NO_POSITION.mjs";
import { parseCallbackFile } from "./callbacks/parseCallbackFile.mjs";
import { planApplicationImport } from "./callbacks/planApplicationImport.mjs";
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

let rounds, fileApps;
try {
  ({ rounds, applications: fileApps } = parseCallbackFile(JSON.parse(readFileSync(positionals[0], "utf8"))));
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
  readAll("callbacks", "id, company, kind, logical_date, debrief, application_id, deleted_at"),
  readAll("callback_updates", "callback_id, parent_id, body, created_at, deleted_at"),
  readAll("applications", "id, company, position, applied_date, created_at, deleted_at"),
]);
const liveApps = applications.filter((a) => a.deleted_at == null);
const appPlan = planApplicationImport(fileApps, liveApps);
const plan = planCallbackImport(rounds, existingRounds(callbacks, updates), appPlan.ids);

const appsToAdd = appPlan.steps.filter((s) => s.type === "add").length;
console.log(`${target}, user ${userId}: ${liveApps.length} live applications and ${callbacks.filter((c) => c.deleted_at == null).length} live callbacks now.`);
if (fileApps.length) {
  const sameDay = fileApps.length - new Set(fileApps.map((a) => `${a.company.trim().toLowerCase()}|${a.position.trim().toLowerCase()}|${a.applied_date}`)).size;
  const days = fileApps.map((a) => a.applied_date).sort();
  console.log(`Applications: the file has ${fileApps.length} (applied ${days[0]} to ${days.at(-1)}; ${sameDay} repeat an earlier row's company, position and day, kept as separate applications; ${fileApps.filter((a) => a.position === NO_POSITION).length} with no position, saved as "${NO_POSITION}").`);
  console.log(`  ${appsToAdd} to add, ${fileApps.length - appsToAdd} already there.\n`);
}

const label = (r) => `${r.date}  ${r.kind.padEnd(9)}  ${r.company}`;
const count = (type) => plan.filter((s) => s.type === type).length;
console.log(`Callbacks: the file has ${rounds.length}.`);
for (const s of plan) {
  const r = s.round;
  const link = s.type === "add" ? (r.application ? `  → application ${r.application}` : "  (no application: left unlinked)") : "";
  const extra = s.type === "add" ? `${r.notes.length ? `  +${r.notes.length} update${r.notes.length === 1 ? "" : "s"}` : ""}${link}`
    : s.type === "finish" ? `  ${[s.link && `link to ${r.application}`, s.debrief !== null && "debrief", s.notes.length && `+${s.notes.length} update${s.notes.length === 1 ? "" : "s"}`].filter(Boolean).join(", ")}`
    : s.type === "differs" ? `  (its ${s.reason} was changed in the app; left alone)` : "";
  console.log(`${{ add: "add   ", finish: "finish", skip: "skip  ", differs: "differs" }[s.type].padEnd(7)}  ${label(r)}${extra}`);
}
console.log(`\n${count("add")} to add, ${count("finish")} to finish, ${count("skip")} already there, ${count("differs")} there with changes (left alone).`);

if (!values.apply) {
  console.log("Dry run: nothing written. Add --apply to write.");
  process.exit(0);
}
if (!appsToAdd && !count("add") && !count("finish")) {
  console.log("Nothing to write.");
  process.exit(0);
}
const rpc = (name, args) => db.rpc(name, args).then(({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
});
let apps;
try {
  apps = await applyApplicationImport(appPlan, rpc, console.log);
} catch (e) {
  console.error(`Stopped: ${e.message}\nSaved before it: ${e.saved?.applications ?? 0} applications, no callbacks. Re-run to finish the rest.`);
  process.exit(1);
}
try {
  const saved = await applyCallbackImport(plan, rpc, console.log, apps.ids);
  console.log(`Saved ${apps.saved} applications, and ${saved.rounds} callbacks (${saved.linked} linked to their application, ${saved.unlinked} unlinked), ${saved.debriefs} debriefs and ${saved.notes} updates on ${target}.`);
} catch (e) {
  const s = e.saved ?? { rounds: 0, debriefs: 0, notes: 0 };
  console.error(`Stopped: ${e.message}\nSaved before it: ${apps.saved} applications, ${s.rounds} callbacks, ${s.debriefs} debriefs, ${s.notes} updates. Re-run to finish the rest.`);
  process.exit(1);
}
