import { copyFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Env files are gitignored, so a new worktree has none; the app and tests need them. */
export function copyEnvFiles(from, to) {
  for (const file of readdirSync(from)) {
    if (file.startsWith(".env") && statSync(join(from, file)).isFile()) copyFileSync(join(from, file), join(to, file));
  }
}
