#!/usr/bin/env node
// Builders: background Claude Code sessions that each make one change in their own worktree,
// on their own branch, while you (or the session that briefed them) keep working.
//
//   npm run builder -- start <name> <brief.md> [--from <branch>] [--model <model>] [--wait]
//   npm run builder -- wait <name> [<name> ...]
//   npm run builder -- status
//   npm run builder -- log <name> [--all]
//   npm run builder -- resume <name> [message]
//   npm run builder -- stop <name>
//
// A builder lives in .claude/worktrees/<name> on branch <name>. Its brief, process id,
// progress notes and log sit in that worktree's .builder/ folder, which git ignores.
// It commits but never pushes or merges: review its branch, then merge it yourself.
//
// A builder is its own process, so nothing tells the session that started it when it ends.
// \`wait\` is how a session finds out: it blocks until each named builder has stopped, prints
// how each one ended, and exits 0 only if every one finished without an error. A Claude Code
// session runs it as a background command, which wakes the session when it exits.
// \`start --wait\` waits the same way right after launching.
// Set CLAUDE_BIN if `claude` isn't on your PATH.

import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { builderState } from "./lib/builderState.mjs";
import { git } from "./lib/git.mjs";
import { worktrees } from "./lib/worktrees.mjs";

const RULES = `You are a TALOS builder: a background Claude Code session working alone in your own git worktree, on your own branch. Nobody is watching, so work this way:
- Read CLAUDE.md and AGENTS.md before writing code, and follow them.
- Commit in small steps as you go, staging files by name, so a stop loses little.
- Keep .builder/progress.md current: what's done, what's next, and what you decided and why. It's how the owner, or you after a restart, picks up where you left off.
- Before each commit, run \`npx tsc --noEmit\` and \`npm run test:unit\`, and fix what fails.
- Never push, never merge branches, never run \`supabase db push\`, and never write to the production database. New migrations stay as files on your branch for the owner to apply.
- \`npm run test:db\` reads production inside a rolled-back transaction, and tests that need your unapplied migrations will fail there. Run it only for SQL changes that are already applied.
- If you're blocked on a decision that's the owner's, write the question at the top of .builder/progress.md and stop.
- End with a short summary: what you built, what you checked and how, and anything left open.`;

const [command, ...args] = process.argv.slice(2);
const main = worktrees()[0].path;
const commands = { start, wait, status, log, resume, stop };
const POLL_MS = 5000;
const VALUE_FLAGS = new Set(["--from", "--model"]); // the flags followed by a value

if (!commands[command]) {
  console.error("usage: npm run builder -- start|status|log|resume|stop ... (see scripts/builder.mjs)");
  process.exit(1);
}
commands[command](args);

function start(args) {
  const [name, briefFile] = args.filter((a, i) => !a.startsWith("--") && !VALUE_FLAGS.has(args[i - 1]));
  if (!name || !briefFile) die("usage: npm run builder -- start <name> <brief.md> [--from <branch>] [--model <model>] [--wait]");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) die("name: lowercase letters, digits and dashes only");
  const brief = resolve(process.cwd(), briefFile);
  if (!existsSync(brief)) die(`no brief at ${brief}`);

  const dir = worktreeDir(name);
  if (existsSync(dir)) die(`${dir} already exists. Use \`resume ${name}\`, or \`npm run cleanup\` first.`);
  if (branchExists(name)) die(`branch ${name} already exists; pick another name`);
  const from = flag(args, "--from") ?? "prestaging";
  if (from === "prestaging" && !branchExists(from)) {
    die("Missing local prestaging. Follow the new checkout instructions in AGENTS.md before starting a builder.");
  }
  claudeBin(); // before making anything, so a missing claude leaves nothing to clean up

  git(["worktree", "add", "-b", name, dir, from], main);
  // Env files are gitignored, so a new worktree has none; the app and tests need them.
  for (const file of readdirSync(main)) {
    if (file.startsWith(".env") && statSync(join(main, file)).isFile()) copyFileSync(join(main, file), join(dir, file));
  }
  console.log("Installing packages…");
  const install = spawnSync("npm", ["ci", "--prefer-offline", "--no-audit", "--no-fund"], { cwd: dir, stdio: "inherit" });
  if (install.status !== 0) {
    // Nothing has run in it yet, so take it all back: then a plain `start` works again.
    git(["worktree", "remove", "--force", dir], main);
    git(["branch", "-D", name], main);
    die(`npm ci failed, so the ${name} worktree and branch were removed. Fix the install, then run \`start\` again.`);
  }

  mkdirSync(join(dir, ".builder"), { recursive: true });
  copyFileSync(brief, join(dir, ".builder", "brief.md"));
  launch(name, ["-p", "Your brief is in .builder/brief.md. Read it, then do the work.", ...modelArgs(args)]);
  console.log(`Builder ${name} started in ${dir}. Check on it with \`npm run builder -- status\`.`);
  if (args.includes("--wait")) return wait([name]);
  console.log(`To be told when it ends, run \`npm run builder -- wait ${name}\` in the background.`);
}

async function wait(args) {
  const names = args.filter((a) => !a.startsWith("--"));
  if (!names.length) die("usage: npm run builder -- wait <name> [<name> ...]");
  for (const name of names) stateOf(name); // an unknown name fails now, not after the others end
  console.log(`Waiting for ${names.join(", ")}…`);
  const pending = new Set(names);
  while (pending.size) {
    for (const name of pending) if (!stateOf(name).running) pending.delete(name);
    if (pending.size) await new Promise((r) => setTimeout(r, POLL_MS));
  }
  const ended = names.map((name) => ({ name, ...outcome(stateOf(name)) }));
  for (const e of ended) console.log(`${e.name}: ${e.text}`);
  console.log("Review a branch with `npm run builder -- log <name>` and its .builder/progress.md.");
  process.exit(ended.every((e) => e.ok) ? 0 : 1);
}

/** How a builder that isn't running ended, for status and wait. */
function outcome(state) {
  if (state.running) return { ok: false, text: "running" };
  if (!state.result) return { ok: false, text: "stopped before finishing" };
  if (state.result.is_error) return { ok: false, text: `failed: ${oneLine(state.result.result ?? state.result.subtype)}` };
  return { ok: true, text: `finished: ${oneLine(state.result.result)}` };
}

function status() {
  const builders = worktrees().filter((wt) => builderState(wt.path));
  if (!builders.length) return console.log("No builders.");
  for (const wt of builders) {
    const ahead = wt.branch ? git(["rev-list", "--count", `main..${wt.branch}`], main) : "?";
    console.log(`${wt.branch ?? wt.path}  (${ahead} commits ahead of main)  ${outcome(builderState(wt.path)).text}`);
  }
}

function log(args) {
  const state = stateOf(args[0]);
  const file = join(state.dir, "log.jsonl");
  if (!existsSync(file)) die(`${args[0]} has no log yet: Claude hasn't started in it`);
  const lines = readFileSync(file, "utf8").split("\n");
  const out = [];
  for (const line of lines) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      if (line.trim()) out.push(`! ${line}`);
      continue;
    }
    if (event.type === "system" && event.subtype === "init") out.push(`=== run started (session ${event.session_id}) ===`);
    if (event.type === "result") out.push(`=== ${event.is_error ? "failed" : "finished"} ===\n${event.result ?? event.subtype}`);
    if (event.type !== "assistant") continue;
    for (const part of event.message?.content ?? []) {
      if (part.type === "text" && part.text.trim()) out.push(part.text.trim());
      if (part.type === "tool_use") {
        const input = part.input ?? {};
        out.push(`  → ${part.name} ${oneLine(input.description ?? input.command ?? input.file_path ?? input.pattern ?? "")}`);
      }
    }
  }
  console.log((args.includes("--all") ? out : out.slice(-40)).join("\n"));
}

function resume(args) {
  const [name, ...words] = args;
  const state = stateOf(name);
  if (state.running) die(`${name} is still running`);
  if (!state.sessionId) die(`${name} has no session to resume; its log is empty`);
  const message = words.join(" ") || "Continue from where you stopped. Read .builder/progress.md and `git log` first.";
  launch(name, ["-p", message, "--resume", state.sessionId]);
  console.log(`Builder ${name} resumed.`);
}

function stop(args) {
  const state = stateOf(args[0]);
  if (!state.running) die(`${args[0]} isn't running`);
  process.kill(-state.pid, "SIGTERM"); // the whole process group: Claude and what it started
  console.log(`Stopped ${args[0]}. Its commits stay on the branch; \`resume\` picks it back up.`);
}

function launch(name, claudeArgs) {
  const dir = worktreeDir(name);
  const bin = claudeBin();
  const logFd = openSync(join(dir, ".builder", "log.jsonl"), "a");
  const child = spawn(
    bin,
    [...claudeArgs, "--name", `builder-${name}`, "--permission-mode", "auto", "--output-format", "stream-json", "--verbose", "--append-system-prompt", RULES],
    { cwd: dir, detached: true, stdio: ["ignore", logFd, logFd] },
  );
  writeFileSync(join(dir, ".builder", "pid"), String(child.pid));
  child.unref();
}

function claudeBin() {
  const bin = process.env.CLAUDE_BIN ?? "claude";
  if (spawnSync("sh", ["-c", 'command -v "$1"', "sh", bin]).status !== 0) {
    die(`can't find \`${bin}\`. Install Claude Code, or set CLAUDE_BIN to its path.`);
  }
  return bin;
}

function stateOf(name) {
  if (!name) die("which builder? `npm run builder -- status` lists them");
  const state = builderState(worktreeDir(name));
  if (!state) die(`no builder named ${name}`);
  return state;
}

function worktreeDir(name) {
  return join(main, ".claude", "worktrees", name);
}

function branchExists(name) {
  try {
    git(["rev-parse", "--verify", "--quiet", `refs/heads/${name}`], main);
    return true;
  } catch {
    return false;
  }
}

function modelArgs(args) {
  const model = flag(args, "--model");
  return model ? ["--model", model] : [];
}

function flag(args, name) {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
}

function oneLine(text) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > 100 ? `${flat.slice(0, 99)}…` : flat;
}

function die(message) {
  console.error(message);
  process.exit(1);
}
