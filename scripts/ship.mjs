#!/usr/bin/env node
// Promotes origin/staging to origin/main (prod), only when that's safe.
//
//   npm run ship                 check everything, then ask before pushing
//   npm run ship -- --dry-run    check everything and stop before pushing
//   npm run ship -- --yes        don't ask
//
// Stops, without pushing, when: local staging isn't pushed; main has commits staging lacks
// (they reached prod without going through staging); there's nothing to ship; a migration new
// on staging isn't applied to prod yet (the owner runs `npx supabase db push`, never this);
// prod has a migration staging doesn't (drift); or tsc or the unit tests fail on staging's tree.
// Never checks out a branch in the main checkout, never forces, never merges: main only moves
// by fast-forward.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { git } from "./lib/git.mjs";
import { worktrees } from "./lib/worktrees.mjs";

const PROD_REF = "qneiloaifvvepvvyvvft";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const yes = args.includes("--yes");
const unknown = args.filter((a) => !["--dry-run", "--yes"].includes(a));
if (unknown.length) stop(`Unknown argument ${unknown.join(" ")}. Use --dry-run or --yes.`);

const main = worktrees()[0].path;
const g = (a) => git(a, main);

function stop(msg) {
  console.error(`\n✗ ${msg}\n\nNothing was pushed.`);
  process.exit(1);
}
const step = (msg) => console.log(`\n== ${msg}`);

// 1. -----------------------------------------------------------------------------------------
step("Fetching origin");
g(["fetch", "origin", "--quiet"]);
const staging = g(["rev-parse", "origin/staging"]);
const mainSha = g(["rev-parse", "origin/main"]);
let localStaging = null;
try {
  localStaging = g(["rev-parse", "--verify", "--quiet", "refs/heads/staging"]);
} catch {}
if (localStaging && localStaging !== staging) {
  const ahead = Number(g(["rev-list", "--count", `origin/staging..${localStaging}`]));
  stop(ahead
    ? `Local staging (${localStaging.slice(0, 7)}) has ${ahead} commit(s) that aren't on origin/staging (${staging.slice(0, 7)}). Push staging, let the owner check talos-staging, then ship.`
    : `Local staging (${localStaging.slice(0, 7)}) is behind origin/staging (${staging.slice(0, 7)}). Bring it up to date (git fetch origin staging:staging), then ship.`);
}
console.log(`origin/main ${mainSha.slice(0, 7)}, origin/staging ${staging.slice(0, 7)}`);

// 2. -----------------------------------------------------------------------------------------
if (!isAncestor(mainSha, staging)) {
  const stray = g(["log", "--oneline", "origin/staging..origin/main"]);
  stop(`origin/main has commits that aren't in origin/staging. They reached prod without going through staging:\n${stray}\n\nMerge main into staging first.`);
}

// 3. -----------------------------------------------------------------------------------------
const shipping = g(["log", "--oneline", "origin/main..origin/staging"]);
if (!shipping) {
  console.log("\nNothing to ship: origin/main already has everything on origin/staging.");
  process.exit(0);
}
const count = shipping.split("\n").length;
step(`${count} commit(s) would ship`);
console.log(shipping);

// 4. -----------------------------------------------------------------------------------------
step("Migrations");
const newMigrations = g(["diff", "--name-only", "--diff-filter=A", "origin/main", "origin/staging", "--", "supabase/migrations"])
  .split("\n").filter((f) => f.endsWith(".sql"));
const stagingVersions = new Set(
  g(["ls-tree", "--name-only", "origin/staging", "supabase/migrations/"])
    .split("\n").filter((f) => f.endsWith(".sql")).map(version),
);

let linked = "";
try {
  linked = readFileSync(join(main, "supabase/.temp/project-ref"), "utf8").trim();
} catch {}
if (linked !== PROD_REF) stop(`The main checkout is linked to "${linked || "nothing"}", not prod (${PROD_REF}). Can't check prod's migrations.`);

const listed = spawnSync("npx", ["supabase", "migration", "list", "--linked", "--workdir", main, "--output-format", "json"], {
  cwd: main, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
});
if (listed.status !== 0) stop(`supabase migration list failed (exit ${listed.status ?? listed.signal}):\n${listed.stderr.trim()}`);
let applied;
try {
  applied = new Set(JSON.parse(listed.stdout).migrations.map((m) => m.remote).filter(Boolean));
} catch (e) {
  stop(`Couldn't read supabase migration list's JSON: ${e.message}`);
}
if (!applied.size) stop("Prod reports no applied migrations. That can't be right, so stopping.");

const unapplied = newMigrations.filter((f) => !applied.has(version(f)));
if (unapplied.length) {
  stop(`Not applied to prod yet:\n${unapplied.map((f) => `  ${f}`).join("\n")}\n\nThe owner runs \`npx supabase db push\` from the main checkout, then ship again.`);
}
const drift = [...applied].filter((v) => !stagingVersions.has(v)).sort();
if (drift.length) {
  stop(`Applied to prod but not in origin/staging (drift):\n${drift.map((v) => `  ${v}`).join("\n")}\n\nFind where they came from before shipping.`);
}
console.log(newMigrations.length
  ? `${newMigrations.length} new, all applied to prod:\n${newMigrations.map((f) => `  ${f}`).join("\n")}`
  : `None new. Prod has all ${applied.size} that staging has.`);

// 5. -----------------------------------------------------------------------------------------
step(`Type check and unit tests on origin/staging (${staging.slice(0, 7)})`);
const tree = mkdtempSync(join(tmpdir(), "talos-ship-"));
let checked = false;
try {
  g(["worktree", "add", "--detach", "--quiet", tree, staging]);
  const lockChanged = g(["rev-parse", `${staging}:package-lock.json`]) !== hashObject(join(main, "package-lock.json"));
  if (!lockChanged && existsSync(join(main, "node_modules"))) {
    console.log("package-lock.json unchanged: using the main checkout's node_modules.");
    symlinkSync(join(main, "node_modules"), join(tree, "node_modules"), "dir");
  } else {
    console.log("package-lock.json changed: npm ci.");
    run("npm", ["ci", "--no-audit", "--no-fund"], tree);
  }
  run("npx", ["tsc", "--noEmit"], tree);
  run("npm", ["run", "test:unit", "--silent"], tree);
  checked = true;
} catch (e) {
  console.error(e.message);
} finally {
  try {
    g(["worktree", "remove", "--force", tree]);
  } catch {}
  rmSync(tree, { recursive: true, force: true });
  g(["worktree", "prune"]);
}
if (!checked) stop("Checks failed on origin/staging's tree.");

// 6. -----------------------------------------------------------------------------------------
step("Summary");
console.log(`${count} commit(s), ${newMigrations.length} new migration(s) (applied to prod), tsc and unit tests pass.`);
console.log(`origin/main ${mainSha.slice(0, 7)} → ${staging.slice(0, 7)} (fast-forward).`);
if (dryRun) {
  console.log("\n--dry-run: every check passed. Stopping before the push.");
  process.exit(0);
}
if (!yes) {
  if (!process.stdin.isTTY) stop("No terminal to ask on. Run with --yes to ship without asking.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nShip ${count} commits to prod? [y/N] `);
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) stop("Not shipped.");
}

// 7. -----------------------------------------------------------------------------------------
step("Pushing origin/staging to main");
// The exact sha, not the name, so a staging push since the checks can't ship unchecked.
const pushed = spawnSync("git", ["push", "origin", `${staging}:refs/heads/main`], { cwd: main, stdio: "inherit" });
if (pushed.status !== 0) stop("git refused the push (not a fast-forward?). Not forcing it. Fetch and look.");
g(["fetch", "origin", "--quiet"]);

// 8. -----------------------------------------------------------------------------------------
const branch = g(["branch", "--show-current"]);
const dirty = g(["status", "--porcelain"]);
if (branch === "main" && !dirty) {
  g(["merge", "--ff-only", "--quiet", "origin/main"]);
  console.log("\nShipped. The main checkout is on the new main.");
} else {
  console.log(`\nShipped. The main checkout is ${branch === "main" ? "dirty" : `on ${branch || "a detached HEAD"}`}, so its local main is behind origin/main.`);
}

function version(file) {
  return file.split("/").pop().split("_")[0];
}

function isAncestor(a, b) {
  return spawnSync("git", ["merge-base", "--is-ancestor", a, b], { cwd: main }).status === 0;
}

function hashObject(path) {
  try {
    return execFileSync("git", ["hash-object", path], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

function run(cmd, cmdArgs, cwd) {
  const r = spawnSync(cmd, cmdArgs, { cwd, stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(" ")} failed (exit ${r.status ?? r.signal}).`);
}
