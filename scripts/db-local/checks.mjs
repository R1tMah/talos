// Runs every scripts/check-*.mjs that works on a local PGlite copy (no Supabase access), one
// after another, and exits 1 if any fails. CI runs this; so can you.
//
//   PGLITE_DIR=/path/outside/repo npm run db:checks

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const scripts = new URL("../", import.meta.url).pathname;

// Each check replays every migration, so a later migration that changes the behaviour it
// pinned down makes it fail for good. These proved their own migration when it shipped and
// are kept as a record; the later migration's own check covers what's true now.
const SUPERSEDED = {
  "check-onboarding.mjs": "onboarding_intent starts sign-ups at 'intent'; onboarding_first_log_last moves the first log to 'done'",
  "check-onboarding-devices.mjs": "onboarding_first_log_last moves the first log to 'done'",
  "check-plaid-owner-only.mjs": "settings_simple made Google owner-only",
  "check-user-storage.mjs": "settings_simple made Google owner-only",
};

for (const f of Object.keys(SUPERSEDED)) if (!existsSync(join(scripts, f))) throw new Error(`SUPERSEDED names ${f}, which is gone: take it out.`);

const checks = readdirSync(scripts)
  .filter((f) => /^check-.*\.mjs$/.test(f) && readFileSync(join(scripts, f), "utf8").includes("db-local/localDb"))
  .sort();

const failed = [];
for (const f of checks) {
  if (SUPERSEDED[f]) {
    console.log(`skip ${f}: ${SUPERSEDED[f]}`);
    continue;
  }
  const started = Date.now();
  const r = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", join(scripts, f)], { encoding: "utf8" });
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  if (r.status === 0) {
    console.log(`ok   ${f} (${secs}s)`);
  } else {
    failed.push(f);
    console.log(`FAIL ${f} (${secs}s)\n${(r.stdout + r.stderr).trim().replace(/^/gm, "     ")}`);
  }
}
console.log(`\n${checks.length - Object.keys(SUPERSEDED).length - failed.length} passed, ${failed.length} failed, ${Object.keys(SUPERSEDED).length} skipped.`);
process.exit(failed.length ? 1 : 0);
