// Local throwaway origin only. Run with node scripts/check-promote.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { git } from "./lib/git.mjs";

const cwd = mkdtempSync(join(tmpdir(), "promote-test-"));
const g = (...args) => git(args, cwd);
const promote = (...args) => execFileSync(process.execPath, [fileURLToPath(new URL("./promote.mjs", import.meta.url)), ...args], {
  cwd, input: args[0] === "--dry-run" ? "n\n" : answer, encoding: "utf8", stdio: "pipe",
});
let answer = "n\n";
try {
  g("init", "-b", "main");
  g("config", "user.name", "Test");
  g("config", "user.email", "test@example.org");
  g("init", "--bare", "remote.git");
  g("remote", "add", "origin", "./remote.git");
  g("commit", "--allow-empty", "-m", "base");
  g("branch", "staging");
  g("push", "origin", "staging");
  g("switch", "-c", "prestaging");
  g("commit", "--allow-empty", "-m", "first");
  g("commit", "--allow-empty", "-m", "second");
  promote("--dry-run");
  promote();
  assert.equal(g("rev-parse", "origin/staging"), g("rev-parse", "main"));
  answer = "y\n";
  promote();
  assert.equal(g("rev-parse", "origin/staging"), g("rev-parse", "HEAD"));
  assert.equal(g("rev-parse", "staging"), g("rev-parse", "HEAD"));
  assert.match(promote(), /Nothing to promote/);
  mkdirSync(join(cwd, "supabase/migrations"), { recursive: true });
  writeFileSync(join(cwd, "supabase/migrations/20261221000000_test.sql"), "select 1;");
  g("add", "supabase/migrations/20261221000000_test.sql");
  g("commit", "-m", "migration");
  assert.throws(() => promote(), /Migration acknowledgement required/);
  promote("--migrations-applied=" + g("rev-parse", "HEAD"));
  g("branch", "-f", "prestaging-old", "main");
  g("switch", "prestaging-old");
  g("branch", "-f", "prestaging", "main");
  assert.throws(() => promote(), /Branch drift/);
  console.log("Promotion checks passed.");
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
