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
const target = local("prestaging");
if (!target) stop("Create local prestaging from origin/staging first.");
git(["fetch", "--quiet", "origin"]);
const base = git(["rev-parse", "refs/remotes/origin/staging"]);
const remote = git(["for-each-ref", "--format=%(objectname)", "refs/remotes/origin/prestaging"]);
const staging = local("staging");
for (const [ref, tip] of [[base, target], [remote, target], [staging, base]]) {
  if (!ref) continue;
  if (git(["rev-list", "--count", tip + ".." + ref]) !== "0") stop("Branch drift. Reconcile staging and prestaging before promotion.");
}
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
