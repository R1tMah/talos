import { execFileSync } from "node:child_process";

/** Runs git and returns its trimmed stdout. Throws when git exits non-zero. */
export function git(args, cwd = process.cwd()) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
