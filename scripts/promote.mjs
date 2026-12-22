import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { git } from "./lib/git.mjs";
import { worktrees } from "./lib/worktrees.mjs";
import { builderState } from "./lib/builderState.mjs";

function stop(message) {
  console.error(message);
  process.exit(1);
}

function local(branch) {
  return git(["branch", "--list", branch, "--format=%(objectname)"]);
}

function syncStaging(base, target) {
  const current = local("staging");
  if (!current || current === target) return;
  if (current !== base) throw new Error("Local staging moved during promotion.");
  const trees = worktrees();
  const tree = trees.find((t) => t.branch === "staging");
  if (!tree) {
    git(["update-ref", "refs/heads/staging", target, base]);
    return;
  }
  const dir = tree.path;
  const dirty = git(["status", "--porcelain"], dir).split("\n").some(line => line && !/^\?\? node_modules\/?$/.test(line));
  const cwd = execFileSync("lsof", ["-nP", "-d", "cwd", "-Fn"], { encoding: "utf8" });
  const busy = cwd.split("\n").some(line => line === "n" + dir || line.startsWith("n" + dir + "/"));
  if (tree === trees[0] || tree.locked || dirty || busy || builderState(dir)?.running ||
      git(["branch", "--show-current"], dir) !== "staging" || local("staging") !== base) {
    throw new Error("Staging worktree changed, dirty or busy at " + dir);
  }
  git(["merge", "--ff-only", target], dir);
}

/**
 * Moves local prestaging, only behind, up to origin/prestaging. Sessions push finished work
 * straight there because the branch is checked out in the main checkout, which they must not
 * touch. A fast-forward of a clean checkout overwrites nothing, so unlike staging's sync this
 * allows the main checkout and the shells sitting in it. Throws with the reason it won't.
 */
function catchUpPrestaging(current, remote) {
  const tree = worktrees().find((t) => t.branch === "prestaging");
  if (!tree) {
    git(["update-ref", "refs/heads/prestaging", remote, current]);
    return;
  }
  const dir = tree.path;
  const dirty = git(["status", "--porcelain", "--untracked-files=no"], dir);
  if (tree.locked) throw new Error(dir + " is locked");
  if (dirty) throw new Error(dir + " has uncommitted changes:\n" + dirty);
  if (builderState(dir)?.running) throw new Error("a builder is running in " + dir);
  git(["merge", "--ff-only", "--quiet", remote], dir);
}

/** The batch's own db-push-staging script, run in its worktree; false when it fails. */
function pushStaging(extra) {
  const r = spawnSync("node", [join(tree, "scripts/db-push-staging.mjs"), ...extra], { cwd: tree, stdio: "inherit" });
  return r.status === 0;
}

function removeTree() {
  if (!tree) return;
  try {
    git(["worktree", "remove", "--force", tree]);
  } catch {}
  rmSync(tree, { recursive: true, force: true });
  tree = null;
}

const args = process.argv.slice(2);
for (const arg of args) {
  if (!["--dry-run"].includes(arg) && !/^--migrations-applied=[a-f0-9]{40}$/.test(arg)) stop("Unknown argument " + arg);
}
let target = local("prestaging");
if (!target) stop("Create local prestaging from origin/staging first.");
git(["fetch", "--quiet", "origin"]);
const base = git(["rev-parse", "refs/remotes/origin/staging"]);
const remote = git(["for-each-ref", "--format=%(objectname)", "refs/remotes/origin/prestaging"]);
const staging = local("staging");
const missing = (tip, ref) => Number(git(["rev-list", "--count", tip + ".." + ref]));
if (remote && missing(target, remote)) {
  const behind = missing(target, remote);
  if (missing(remote, target)) {
    stop(`Branch drift: local prestaging and origin/prestaging have diverged (${missing(remote, target)} local commit(s) ` +
      `not pushed, ${behind} pushed commit(s) not local). Reconcile them before promotion.`);
  }
  if (args.includes("--dry-run")) {
    console.log(`Local prestaging is ${behind} commit(s) behind origin/prestaging; promote will fast-forward it.`);
  } else {
    try {
      catchUpPrestaging(target, remote);
    } catch (error) {
      stop(`Local prestaging is ${behind} commit(s) behind origin/prestaging and couldn't be fast-forwarded: ` +
        `${error.message}. Run git merge --ff-only origin/prestaging there, then promote again.`);
    }
    console.log(`Fast-forwarded local prestaging by ${behind} commit(s) to origin/prestaging.`);
  }
  target = remote;
}
if (missing(target, base)) stop(`Branch drift: origin/staging has ${missing(target, base)} commit(s) that prestaging lacks. Reconcile before promotion.`);
if (staging && missing(base, staging)) stop(`Branch drift: local staging has ${missing(base, staging)} commit(s) that origin/staging lacks. Reconcile before promotion.`);
if (base === target) {
  console.log("Nothing to promote.");
  process.exit(0);
}
const range = base + ".." + target;
console.log(git(["log", "--oneline", range]));
const files = git(["diff", "--name-status", "--no-renames", range, "--", "supabase/migrations"]);
const migrations = files ? files.split("\n") : [];
if (migrations.length) {
  console.log(files);
  if (migrations.some(line => !line.startsWith("A\t"))) stop("Existing migrations changed. Fix forward.");
}
// --migrations-applied=<target> says staging's database already has them, so promotion skips db push.
const applyMigrations = migrations.length > 0 && !args.includes("--migrations-applied=" + target);
let tree = null;
if (applyMigrations) {
  // db push runs from a temporary worktree of exactly this commit, so it can only apply the
  // batch's migrations, never another session's uncommitted file in a shared checkout.
  tree = mkdtempSync(join(tmpdir(), "talos-promote-"));
  process.on("exit", removeTree);
  git(["worktree", "add", "--detach", "--quiet", tree, target]);
  const main = worktrees()[0].path;
  if (existsSync(join(main, "node_modules"))) symlinkSync(join(main, "node_modules"), join(tree, "node_modules"), "dir");
  if (!pushStaging(["--dry-run"])) stop("Couldn't list staging's pending migrations. Nothing was applied or pushed.");
}
console.log("Promote prestaging " + target + " to staging.");
if (args.includes("--dry-run")) process.exit(0);
{
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(applyMigrations
    ? `Apply ${migrations.length} migration(s) to staging's database, then push this batch to staging? [y/N] `
    : "Push this batch to staging? [y/N] ");
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) process.exit(0);
}
if (local("prestaging") !== target) stop("Prestaging changed. Review the batch again.");
if (applyMigrations) {
  if (!pushStaging([])) {
    stop("Applying migrations to staging failed, so staging's code was NOT pushed. Staging's database may now have " +
      "some of them. Fix the cause and run npm run promote again: db push skips what's already applied.");
  }
  console.log("Migrations applied to staging.");
}
git(["push", "origin", target + ":refs/heads/staging"]);
console.log("Pushed staging " + target);
try {
  syncStaging(staging, target);
} catch (error) {
  console.warn("Local staging needs a manual fast-forward before ship.", error.message);
}
