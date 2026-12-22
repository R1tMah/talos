#!/usr/bin/env node
// Finds worktrees whose work has already landed in main and can go.
//
//   npm run cleanup                                  list every worktree and whether it can go
//   npm run cleanup -- --remove                      remove the ones that can
//   npm run cleanup -- --remove --delete-branches    and delete their branches too
//
// A worktree can go when it has no uncommitted changes, no builder running in it, and
// everything on it is in main. "In main" covers each way TALOS lands work: a merge, a rebase
// or cherry-pick (same changes under new commit ids), and a squash (main has the same
// content in every file the branch touched). Branches are kept unless you ask, so you can
// still check one out to test it.

import { existsSync, realpathSync } from "node:fs";
import { builderState } from "./lib/builderState.mjs";
import { git } from "./lib/git.mjs";
import { liveWorktree } from "./lib/liveWorktree.mjs";
import { portRegistry } from "./lib/portRegistry.mjs";
import { worktrees } from "./lib/worktrees.mjs";

const args = process.argv.slice(2);
const remove = args.includes("--remove");
const deleteBranches = args.includes("--delete-branches");

const [main, ...others] = worktrees();
const registry = portRegistry();
const live = realPath(liveWorktree(main.path).path);
let removable = 0;

for (const wt of others) {
  const reason = keepReason(wt);
  const label = `${wt.branch ?? `(detached at ${wt.head.slice(0, 7)})`}  ${wt.path}`;
  if (reason) {
    console.log(`keep    ${label}\n        ${reason}`);
    continue;
  }
  removable++;
  if (!remove) {
    console.log(`can go  ${label}${wt.locked ? "  (locked; --remove unlocks it)" : ""}`);
    continue;
  }
  try {
    if (wt.locked) git(["worktree", "unlock", wt.path], main.path);
    git(["worktree", "remove", wt.path], main.path);
    delete registry.ports[wt.path];
    console.log(`removed ${label}`);
    if (deleteBranches && wt.branch) {
      git(["branch", "-D", wt.branch], main.path); // -D: a squashed or rebased branch isn't an ancestor of main
      console.log(`        deleted branch ${wt.branch}`);
    }
  } catch (e) {
    console.log(`failed  ${label}\n        ${String(e.stderr ?? e.message).trim()}`);
  }
}

git(["worktree", "prune"], main.path);
for (const path of Object.keys(registry.ports)) if (!existsSync(path)) delete registry.ports[path];
registry.save();

if (!others.length) console.log("No worktrees besides main.");
else if (!remove && removable) console.log(`\n${removable} can go. Run \`npm run cleanup -- --remove\` to remove them.`);

/** Why this worktree has to stay, or null when it can go. */
function keepReason(wt) {
  if (!existsSync(wt.path)) return null; // folder already gone; prune tidies it
  // Detached, clean and wholly in prestaging, so it would otherwise always "go".
  if (realPath(wt.path) === live) return "always-on prestaging server (npm run live)";
  if (builderState(wt.path)?.running) return "a builder is still running in it";
  if (git(["status", "--porcelain"], wt.path)) return "it has uncommitted changes";
  if (!landed(wt.head)) {
    const ahead = git(["rev-list", "--count", `${main.branch}..${wt.head}`], main.path);
    return `${ahead} commit(s) not in ${main.branch}`;
  }
  return null;
}

function landed(commit) {
  const into = main.branch ?? main.head;
  if (succeeds(["merge-base", "--is-ancestor", commit, into])) return true;
  // Rebased or cherry-picked: `git cherry` marks each commit whose change main already has with "-".
  const cherry = git(["cherry", into, commit], main.path);
  if (cherry && !cherry.split("\n").some((l) => l.startsWith("+"))) return true;
  // Squashed: every file the branch changed reads the same in main as on the branch.
  const base = git(["merge-base", into, commit], main.path);
  const files = git(["diff", "--name-only", base, commit], main.path).split("\n").filter(Boolean);
  return files.length > 0 && succeeds(["diff", "--quiet", commit, into, "--", ...files]);
}

function realPath(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function succeeds(gitArgs) {
  try {
    git(gitArgs, main.path);
    return true;
  } catch {
    return false;
  }
}
