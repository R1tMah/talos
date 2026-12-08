import { git } from "./git.mjs";

/**
 * Every checkout of this repo, from `git worktree list`. Git always lists the main checkout
 * first, so `worktrees()[0]` is the main one wherever this runs from.
 */
export function worktrees(cwd = process.cwd()) {
  return git(["worktree", "list", "--porcelain"], cwd)
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const wt = { path: "", head: "", branch: null, locked: false };
      for (const line of block.split("\n")) {
        const [key, ...rest] = line.split(" ");
        const value = rest.join(" ");
        if (key === "worktree") wt.path = value;
        else if (key === "HEAD") wt.head = value;
        else if (key === "branch") wt.branch = value.replace(/^refs\/heads\//, "");
        else if (key === "locked") wt.locked = true;
      }
      return wt;
    });
}
