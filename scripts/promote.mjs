import { execFileSync } from "node:child_process";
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
if (files) {
  console.log(files);
  if (files.split("\n").some(line => !line.startsWith("A\t"))) stop("Existing migrations changed. Fix forward.");
  if (!args.includes("--migrations-applied=" + target)) {
    console.log("After approval, run npm run db:push:staging from a clean checkout of " + target +
      " and confirm with npm run promote -- --migrations-applied=" + target);
    if (!args.includes("--dry-run")) stop("Migration acknowledgement required.");
  }
}
console.log("Promote prestaging " + target + " to staging.");
if (args.includes("--dry-run")) process.exit(0);
{
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("Push this batch to staging? [y/N] ");
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) process.exit(0);
}
if (local("prestaging") !== target) stop("Prestaging changed. Review the batch again.");
git(["push", "origin", target + ":refs/heads/staging"]);
console.log("Pushed staging " + target);
try {
  syncStaging(staging, target);
} catch (error) {
  console.warn("Local staging needs a manual fast-forward before ship.", error.message);
}
