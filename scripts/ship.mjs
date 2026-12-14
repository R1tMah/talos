#!/usr/bin/env node
// Promotes origin/staging to origin/main (prod), only when that's safe, and applies staging's
// migrations to prod's database first.
//
//   npm run ship                 check everything, ask, apply migrations, then push main
//   npm run ship -- --dry-run    check everything and show what it would apply; change nothing
//   npm run ship -- --yes        don't ask
//
// Stops, changing nothing, when: local staging isn't pushed; main has commits staging lacks
// (they reached prod without going through staging); there's nothing to ship; prod has a
// migration staging doesn't (drift); a pending migration is dated before prod's newest; or tsc
// or the unit tests fail on staging's tree.
//
// Migrations are applied by `supabase db push` from the temporary worktree of the exact sha
// being shipped, never from the main checkout: main lacks staging's files until the ship lands,
// and it can hold other sessions' uncommitted ones. They land before the git push, because prod's
// code must never run ahead of its schema. If anything fails between the two, re-running ship
// finds them applied and continues.
//
// Never checks out a branch in the main checkout, never forces, never merges: main only moves
// by fast-forward.
//
// TALOS_SHIP_SUPABASE=<path> runs that command instead of `npx supabase`. It exists for the
// sandbox tests of this script; leave it unset.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { git } from "./lib/git.mjs";
import { worktrees } from "./lib/worktrees.mjs";

const PROD_REF = "qneiloaifvvepvvyvvft";
const SUPABASE = process.env.TALOS_SHIP_SUPABASE ? [process.env.TALOS_SHIP_SUPABASE] : ["npx", "supabase"];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const yes = args.includes("--yes");
const unknown = args.filter((a) => !["--dry-run", "--yes"].includes(a));
if (unknown.length) stop(`Unknown argument ${unknown.join(" ")}. Use --dry-run or --yes.`);

const checkouts = worktrees();
const main = checkouts[0].path;
const g = (a) => git(a, main);

let tree = null;
let appliedByThisRun = [];
let pending = [];
process.on("exit", removeTree);
process.on("SIGINT", () => process.exit(130));

function stop(msg) {
  console.error(`\n✗ ${msg}\n\n${state()}`);
  process.exit(1);
}

function state() {
  if (!appliedByThisRun.length) return "Nothing was pushed, and nothing was applied to prod's database.";
  const left = pending.filter((f) => !appliedByThisRun.includes(f));
  return [
    `Prod's DATABASE changed: this run applied\n${indent(appliedByThisRun)}`,
    left.length ? `Still not applied:\n${indent(left)}` : "",
    "origin/main was NOT pushed, so prod's current code is running on the new schema.",
    "Fix the cause and run `npm run ship` again: it finds what's applied and continues from there.",
  ].filter(Boolean).join("\n");
}

const step = (msg) => console.log(`\n== ${msg}`);
const indent = (list) => list.map((f) => `  ${f}`).join("\n");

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
const stagingFiles = g(["ls-tree", "--name-only", "origin/staging", "supabase/migrations/"])
  .split("\n").filter((f) => f.endsWith(".sql"));
const stagingVersions = new Set(stagingFiles.map(version));

let linked = "";
try {
  linked = readFileSync(join(main, "supabase/.temp/project-ref"), "utf8").trim();
} catch {}
if (linked !== PROD_REF) stop(`The main checkout is linked to "${linked || "nothing"}", not prod (${PROD_REF}). Can't check prod's migrations.`);

let applied;
try {
  applied = appliedOnProd(main);
} catch (e) {
  stop(e.message);
}
const drift = [...applied].filter((v) => !stagingVersions.has(v)).sort();
if (drift.length) {
  stop(`Applied to prod but not in origin/staging (drift):\n${drift.map(describeDrift).join("\n")}\n\nThat's usually a \`db push\` run from a checkout holding someone's unfinished migration. Get those files committed and through staging (or reverted on prod by a new migration) before shipping.`);
}
pending = stagingFiles.filter((f) => !applied.has(version(f)));
const newestApplied = [...applied].sort().at(-1);
const early = pending.filter((f) => version(f) < newestApplied);
if (early.length) {
  stop(`Dated before prod's newest applied migration (${newestApplied}), so \`db push\` would refuse them:\n${indent(early)}\n\nRename them with a later timestamp on a branch, through staging.`);
}
console.log(pending.length
  ? `${pending.length} not applied to prod yet. Ship applies them after the checks:\n${indent(pending)}`
  : `None pending. Prod has all ${applied.size} that staging has.`);

// 5. -----------------------------------------------------------------------------------------
step(`Type check and unit tests on origin/staging (${staging.slice(0, 7)})`);
tree = mkdtempSync(join(tmpdir(), "talos-ship-"));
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
} catch (e) {
  console.error(e.message);
  stop("Checks failed on origin/staging's tree.");
}

// 6. -----------------------------------------------------------------------------------------
step("Summary");
console.log(`${count} commit(s); tsc and unit tests pass.`);
console.log(pending.length
  ? `Would apply ${pending.length} migration(s) to prod's database, from origin/staging's tree:\n${indent(pending)}`
  : "No migrations to apply.");
console.log(`Then origin/main ${mainSha.slice(0, 7)} → ${staging.slice(0, 7)} (fast-forward).`);
if (dryRun) {
  console.log("\n--dry-run: every check passed. Stopping before applying or pushing anything.");
  process.exit(0);
}
if (!yes) {
  if (!process.stdin.isTTY) stop("No terminal to ask on. Run with --yes to ship without asking.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const question = pending.length
    ? `\nApply ${pending.length} migration(s) to prod (can't be undone), then ship ${count} commit(s)? [y/N] `
    : `\nShip ${count} commit(s) to prod? [y/N] `;
  const answer = await rl.question(question);
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) stop("Not shipped.");
}

// 7. -----------------------------------------------------------------------------------------
if (pending.length) {
  step(`Applying ${pending.length} migration(s) to prod (${PROD_REF})`);
  if (git(["rev-parse", "HEAD"], tree) !== staging) stop(`The temporary worktree isn't at ${staging.slice(0, 7)}.`);
  const stray = git(["status", "--porcelain", "--untracked-files=all", "--ignored", "--", "supabase/migrations"], tree);
  if (stray) stop(`The temporary worktree's supabase/migrations isn't clean, so db push could apply files that aren't in origin/staging:\n${stray}`);

  const temp = join(tree, "supabase/.temp");
  cpSync(join(main, "supabase/.temp"), temp, { recursive: true });
  let treeRef = "";
  try {
    treeRef = readFileSync(join(temp, "project-ref"), "utf8").trim();
  } catch {}
  if (treeRef !== PROD_REF) stop(`The temporary worktree is linked to "${treeRef || "nothing"}", not prod (${PROD_REF}). Not pushing.`);

  const pushed = supabase(["db", "push", "--workdir", tree, "--yes"], tree, "inherit");

  // Whatever db push said, prod's own list is the truth about what's applied now.
  let after;
  try {
    after = appliedOnProd(tree);
  } catch (e) {
    console.error(`\n✗ db push ${pushed.status === 0 ? "finished" : "failed"}, then reading prod's migration list failed:\n${e.message}\n\nProd's database may have changed. Check with \`npx supabase migration list --linked\` from the main checkout. origin/main was NOT pushed. Run \`npm run ship\` again: it continues from what's applied.`);
    process.exit(1);
  }
  appliedByThisRun = pending.filter((f) => after.has(version(f)));
  const missing = pending.filter((f) => !after.has(version(f)));
  if (pushed.status !== 0 || missing.length) {
    stop(`supabase db push ${pushed.status === 0 ? "exited 0, but prod still lacks some migrations" : `failed (exit ${pushed.status ?? pushed.signal})`}.`);
  }
  console.log(`Applied, and confirmed in prod's migration list:\n${indent(appliedByThisRun)}`);
}
removeTree();

// 8. -----------------------------------------------------------------------------------------
step("Pushing origin/staging to main");
// The exact sha, not the name, so a staging push since the checks can't ship unchecked.
const pushed = spawnSync("git", ["push", "origin", `${staging}:refs/heads/main`], { cwd: main, stdio: "inherit" });
if (pushed.status !== 0) stop("git refused the push (not a fast-forward?). Not forcing it. Fetch and look.");
g(["fetch", "origin", "--quiet"]);

// 9. -----------------------------------------------------------------------------------------
const branch = g(["branch", "--show-current"]);
const dirty = g(["status", "--porcelain"]);
if (branch === "main" && !dirty) {
  g(["merge", "--ff-only", "--quiet", "origin/main"]);
  console.log("\nShipped. The main checkout is on the new main.");
} else {
  console.log(`\nShipped. The main checkout is ${branch === "main" ? "dirty" : `on ${branch || "a detached HEAD"}`}, so its local main is behind origin/main.`);
}

function appliedOnProd(workdir) {
  const listed = supabase(["migration", "list", "--linked", "--workdir", workdir, "--output-format", "json"], workdir, "pipe");
  if (listed.status !== 0) throw new Error(`supabase migration list failed (exit ${listed.status ?? listed.signal}):\n${(listed.stderr ?? "").trim()}`);
  let set;
  try {
    set = new Set(JSON.parse(listed.stdout).migrations.map((m) => m.remote).filter(Boolean));
  } catch (e) {
    throw new Error(`Couldn't read supabase migration list's JSON: ${e.message}`);
  }
  if (!set.size) throw new Error("Prod reports no applied migrations. That can't be right.");
  return set;
}

// Where a drifted version's file lives, if any checkout of this repo has it. Untracked in the
// main checkout is how the first drift happened.
function describeDrift(v) {
  const found = [];
  for (const wt of checkouts) {
    const dir = join(wt.path, "supabase/migrations");
    let names = [];
    try {
      names = readdirSync(dir).filter((n) => n.startsWith(`${v}_`));
    } catch {}
    for (const n of names) {
      const rel = `supabase/migrations/${n}`;
      const tracked = spawnSync("git", ["ls-files", "--error-unmatch", rel], { cwd: wt.path, stdio: "ignore" }).status === 0;
      const where = wt.path === main ? "the main checkout" : `worktree ${wt.path} (${wt.branch ?? "detached"})`;
      found.push(`${tracked ? "committed" : "UNTRACKED"} in ${where}: ${join(wt.path, rel)}`);
    }
  }
  return found.length ? `  ${v}\n${found.map((f) => `      ${f}`).join("\n")}` : `  ${v} (no file for it in any checkout of this repo)`;
}

function supabase(cmdArgs, cwd, stdio) {
  return spawnSync(SUPABASE[0], [...SUPABASE.slice(1), ...cmdArgs], {
    cwd, encoding: "utf8", stdio: stdio === "inherit" ? "inherit" : ["ignore", "pipe", "pipe"],
  });
}

function removeTree() {
  if (!tree) return;
  try {
    g(["worktree", "remove", "--force", tree]);
  } catch {}
  rmSync(tree, { recursive: true, force: true });
  try {
    g(["worktree", "prune"]);
  } catch {}
  tree = null;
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
