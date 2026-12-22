#!/usr/bin/env node
// An always-on dev server for origin/prestaging at http://localhost:3100, so integrated work
// can be checked in one place whatever other worktrees are doing.
//
//   npm run live                       set up, start `next dev -p 3100`, follow origin/prestaging
//   npm run live -- --once             set up or update the checkout once, start no server
//   npm run live -- --install-agent    write a launchd agent that keeps `npm run live` running
//   npm run live -- --uninstall-agent  remove it
//
// The checkout is a detached worktree (the main checkout holds the prestaging branch). Every
// minute it fetches; when origin/prestaging moves it checks out the new commit and lets hot
// reload pick it up, or reinstalls and restarts when package-lock.json changed. It never
// moves a checkout with uncommitted changes.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { copyEnvFiles } from "./lib/copyEnvFiles.mjs";
import { git } from "./lib/git.mjs";
import { isPortFree } from "./lib/isPortFree.mjs";
import { liveWorktree } from "./lib/liveWorktree.mjs";
import { worktrees } from "./lib/worktrees.mjs";

const REF = "origin/prestaging";
const LABEL = "com.talos.live";
const PLIST = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);

const args = process.argv.slice(2);
const main = worktrees()[0].path;
const { path: dir, port } = liveWorktree(main);

if (args.includes("--install-agent")) installAgent();
else if (args.includes("--uninstall-agent")) uninstallAgent();
else if (args.includes("--once")) {
  if (!setUp()) process.exit(1);
} else await serve();

async function serve() {
  if (!(await isPortFree(port))) {
    // Exit 0: the launchd agent restarts only on failure, and a busy port isn't one.
    log(`Port ${port} is in use, so the live server is probably already running: http://localhost:${port}`);
    process.exit(0);
  }
  if (!setUp()) process.exit(1);

  let server = start();
  let stopping = false;
  const shutDown = () => {
    stopping = true;
    stop(server).then(() => process.exit(0));
  };
  process.on("SIGINT", shutDown);
  process.on("SIGTERM", shutDown);

  let busy = false;
  setInterval(async () => {
    if (busy || stopping) return;
    busy = true;
    try {
      const moved = update();
      if (moved?.lockChanged) {
        log("package-lock.json changed: stopping the server to reinstall");
        await stop(server);
        if (!install()) process.exit(1); // a restart's setUp sees the half-done install and retries it
        if (!stopping) server = start();
      }
    } finally {
      busy = false;
    }
  }, 60_000);

  function start() {
    log(`Serving ${REF} (${describe("HEAD")}) from ${dir} → http://localhost:${port}`);
    const child = spawn(join(dir, "node_modules", ".bin", "next"), ["dev", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: dir,
      // Signs the owner in without the login page (utils/supabase/autoSignInAllowed.ts).
      env: { ...process.env, TALOS_AUTO_SIGN_IN: "1" },
      stdio: "inherit",
      detached: true, // its own process group, so stop() takes next's workers down with it
    });
    child.on("error", (e) => {
      log(`Couldn't start next: ${e.message}`);
      process.exit(1);
    });
    child.on("exit", (code, signal) => {
      if (child.stopping) return;
      log(`next dev exited (${signal ?? code}); exiting so launchd (or you) can restart it`);
      process.exit(1);
    });
    return child;
  }
}

function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  child.stopping = true;
  return new Promise((resolve) => {
    child.once("exit", resolve);
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      resolve();
    }
  });
}

/** Makes the checkout if it's missing and brings it up to date. False if it can't be served. */
function setUp() {
  const fetched = fetch();
  if (!existsSync(dir)) {
    if (!fetched) {
      log(`No checkout at ${dir}, and the fetch failed, so there's nothing to serve.`);
      return false;
    }
    log(`Creating ${dir} at ${REF}`);
    git(["worktree", "add", "--detach", dir, REF], main);
    // Locked so `git worktree prune` and the like leave it alone; cleanup.mjs keeps it by path.
    git(["worktree", "lock", "--reason", "always-on prestaging server (npm run live)", dir], main);
    copyEnvFiles(main, dir);
    return install();
  }
  const moved = fetched ? update({ fetched: true }) : null;
  // npm writes this last, so its absence also catches an install that failed partway.
  if (moved?.lockChanged || !existsSync(join(dir, "node_modules", ".package-lock.json"))) return install();
  return true;
}

/**
 * Fetches and checks out origin/prestaging's new commit, if it moved and the checkout is
 * clean. Returns { lockChanged } after a move, null otherwise.
 */
function update({ fetched = false } = {}) {
  if (!fetched && !fetch()) return null;
  const from = git(["rev-parse", "HEAD"], dir);
  const to = git(["rev-parse", REF], dir);
  if (from === to) return null;
  const dirty = git(["status", "--porcelain"], dir);
  if (dirty) {
    if (update.refused !== to) log(`Not updating to ${describe(to)}: ${dir} has uncommitted changes:\n${dirty}`);
    update.refused = to;
    return null;
  }
  const lockChanged = !succeeds(["diff", "--quiet", from, to, "--", "package-lock.json"]);
  git(["checkout", "--quiet", "--detach", to], dir);
  log(`Updated ${from.slice(0, 7)} → ${describe(to)}${lockChanged ? " (package-lock.json changed)" : ""}`);
  return { lockChanged };
}

function fetch() {
  try {
    git(["fetch", "--quiet", "origin", "prestaging"], main);
    return true;
  } catch (e) {
    log(`git fetch failed, will retry: ${String(e.stderr ?? e.message).trim()}`);
    return false;
  }
}

function install() {
  log("Installing packages…");
  const result = spawnSync("npm", ["ci", "--prefer-offline", "--no-audit", "--no-fund"], { cwd: dir, stdio: "inherit" });
  if (result.status !== 0) log(`npm ci failed in ${dir}`);
  return result.status === 0;
}

function installAgent() {
  // PATH's npm first: Homebrew's /opt/homebrew/bin/npm survives a node upgrade, while
  // process.execPath names the versioned Cellar folder that the upgrade deletes.
  const npm = spawnSync("sh", ["-c", "command -v npm"], { encoding: "utf8" }).stdout.trim() || join(dirname(process.execPath), "npm");
  if (!existsSync(npm)) {
    console.error(`Can't find npm (tried ${npm}); the agent needs an absolute path to it.`);
    process.exit(1);
  }
  const logFile = join(homedir(), ".talos", "live.log");
  mkdirSync(dirname(logFile), { recursive: true });
  mkdirSync(dirname(PLIST), { recursive: true });
  // launchd starts with a bare PATH; npm's shebang needs node, and the script needs git.
  const path = [...new Set([dirname(npm), "/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"])].join(":");
  writeFileSync(
    PLIST,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(npm)}</string>
    <string>run</string>
    <string>live</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(main)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${xml(path)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string>${xml(logFile)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(logFile)}</string>
</dict>
</plist>
`,
  );
  console.log(`Wrote ${PLIST}. It runs \`npm run live\` in ${main} and logs to ${logFile}.`);
  console.log(`Load it with:\n  launchctl bootstrap gui/$(id -u) ${PLIST}`);
}

function uninstallAgent() {
  if (!existsSync(PLIST)) return console.log(`No agent at ${PLIST}.`);
  rmSync(PLIST);
  console.log(`Removed ${PLIST}. If it was loaded, also run:\n  launchctl bootout gui/$(id -u)/${LABEL}`);
}

function describe(commit) {
  return git(["log", "-1", "--format=%h %s", commit], dir);
}

function succeeds(gitArgs) {
  try {
    git(gitArgs, dir);
    return true;
  } catch {
    return false;
  }
}

function xml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function log(message) {
  console.log(`[live ${new Date().toLocaleTimeString("en-GB")}] ${message}`);
}
