// Local throwaway origin only. Run with node scripts/check-promote.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  // Stands in for the batch's db-push-staging.mjs: logs each call, and the apply (no --dry-run)
  // fails while the batch's FAIL file exists.
  mkdirSync(join(cwd, "scripts"), { recursive: true });
  writeFileSync(join(cwd, "scripts/db-push-staging.mjs"), `import { appendFileSync, existsSync } from "node:fs";
const dry = process.argv.includes("--dry-run");
appendFileSync(${JSON.stringify(join(cwd, "db-push.log"))}, (dry ? "dry" : "apply") + "\\n");
process.exit(!dry && existsSync(new URL("../FAIL", import.meta.url)) ? 1 : 0);
`);
  writeFileSync(join(cwd, "FAIL"), "");
  g("add", "supabase/migrations/20261221000000_test.sql", "scripts/db-push-staging.mjs", "FAIL");
  g("commit", "-m", "migration");
  const before = g("rev-parse", "origin/staging");
  const log = () => readFileSync(join(cwd, "db-push.log"), "utf8").trim().split("\n");
  assert.match(promote("--dry-run"), /Promote prestaging/);
  assert.deepEqual(log(), ["dry"]);
  assert.throws(() => promote(), /staging's code was NOT pushed/);
  g("fetch", "origin");
  assert.equal(g("rev-parse", "origin/staging"), before);
  assert.deepEqual(log(), ["dry", "dry", "apply"]);
  g("rm", "-q", "FAIL");
  g("commit", "-m", "migration fixed");
  assert.match(promote(), /Migrations applied to staging/);
  assert.equal(g("rev-parse", "origin/staging"), g("rev-parse", "HEAD"));
  assert.deepEqual(log(), ["dry", "dry", "apply", "dry", "apply"]);
  writeFileSync(join(cwd, "supabase/migrations/20261222000000_test.sql"), "select 2;");
  g("add", "supabase/migrations/20261222000000_test.sql");
  g("commit", "-m", "applied by hand");
  promote("--migrations-applied=" + g("rev-parse", "HEAD"));
  assert.equal(g("rev-parse", "origin/staging"), g("rev-parse", "HEAD"));
  assert.equal(log().length, 5);
  // Another session pushed to origin/prestaging; local prestaging is only behind.
  const pushElsewhere = (message) => {
    g("switch", "--quiet", "--detach");
    g("commit", "--allow-empty", "-m", message);
    g("push", "--quiet", "origin", "HEAD:refs/heads/prestaging");
    g("switch", "--quiet", "prestaging");
  };
  pushElsewhere("pushed by another session");
  const behind = g("rev-parse", "prestaging");
  assert.match(promote("--dry-run"), /1 commit\(s\) behind origin\/prestaging; promote will fast-forward it/);
  assert.equal(g("rev-parse", "prestaging"), behind);
  assert.match(promote(), /Fast-forwarded local prestaging by 1 commit/);
  assert.equal(g("rev-parse", "prestaging"), g("rev-parse", "origin/prestaging"));
  assert.equal(g("rev-parse", "origin/staging"), g("rev-parse", "origin/prestaging"));
  pushElsewhere("pushed again");
  writeFileSync(join(cwd, "scripts/db-push-staging.mjs"), "// uncommitted\n");
  assert.throws(() => promote(), /couldn't be fast-forwarded: .* has uncommitted changes/s);
  g("checkout", "--", "scripts/db-push-staging.mjs");
  g("commit", "--allow-empty", "-m", "merged locally, not pushed");
  assert.throws(() => promote(), /diverged \(1 local commit\(s\) not pushed, 1 pushed commit\(s\) not local\)/);
  g("reset", "--quiet", "--hard", "origin/prestaging");
  g("push", "--quiet", "origin", "--delete", "prestaging");
  g("fetch", "--quiet", "--prune", "origin");
  g("branch", "-f", "prestaging-old", "main");
  g("switch", "prestaging-old");
  g("branch", "-f", "prestaging", "main");
  assert.throws(() => promote(), /Branch drift/);
  console.log("Promotion checks passed.");
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
