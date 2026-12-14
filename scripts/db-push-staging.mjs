#!/usr/bin/env node
// Pushes pending migrations to the STAGING Supabase project, and only there.
//
//   npm run db:push:staging                 show what's pending, then apply it
//   npm run db:push:staging -- --dry-run    show what's pending and stop
//
// The repo's own supabase/ stays linked to prod, and other sessions share it, so this links a
// throwaway workdir instead: config.toml copied, migrations symlinked. There is deliberately no
// prod twin: prod's migrations go through `npm run ship`.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STAGING_REF } from "./lib/staging.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const passThrough = args.filter((a) => a !== "--dry-run");
const retarget = passThrough.find((a) => /^--(db-url|project-ref|linked|local|workdir|profile)\b/.test(a));
if (retarget) {
  console.error(`Refusing ${retarget}: this script only ever pushes to staging (${STAGING_REF}).`);
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "talos-staging-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

mkdirSync(join(work, "supabase"));
copyFileSync(join(repo, "supabase/config.toml"), join(work, "supabase/config.toml"));
symlinkSync(join(repo, "supabase/migrations"), join(work, "supabase/migrations"));

supabase(["link", "--project-ref", STAGING_REF]);

// Checked after linking, not trusted from the argument: this is what db push will target.
let linked = "";
try {
  linked = readFileSync(join(work, "supabase/.temp/project-ref"), "utf8").trim();
} catch {}
if (linked !== STAGING_REF) {
  console.error(`Refusing: the workdir is linked to "${linked || "nothing"}", not staging (${STAGING_REF}).`);
  process.exit(1);
}

console.log(`\n== Pending on staging (${STAGING_REF}) ==`);
supabase(["db", "push", "--dry-run", ...passThrough]);
if (dryRun) process.exit(0);

console.log(`\n== Applying to staging (${STAGING_REF}) ==`);
supabase(["db", "push", "--yes", ...passThrough]);

function supabase(cmd) {
  const r = spawnSync("npx", ["supabase", "--workdir", work, ...cmd], { cwd: repo, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`supabase ${cmd.join(" ")} failed (exit ${r.status ?? r.signal}).`);
    process.exit(r.status || 1);
  }
}
