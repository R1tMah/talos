#!/usr/bin/env node
// `npm run dev` from any checkout. The main checkout always gets port 3000, which the Chrome
// extension expects. Each worktree gets its own port from 3001 up, remembered in
// ~/.talos/ports.json so it stays the same between runs, and several can run at once.
//
//   npm run dev                    start Next on this checkout's port
//   npm run dev -- --print-port    print the port and exit
//   npm run dev -- --turbo ...     anything else is passed to `next dev`

import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";
import { git } from "./lib/git.mjs";
import { portRegistry } from "./lib/portRegistry.mjs";
import { worktrees } from "./lib/worktrees.mjs";

const MAIN_PORT = 3000;
const FIRST = 3001;
const LAST = 3099;

function isFree(port) {
  return new Promise((resolve) => {
    const server = createServer()
      .once("error", () => resolve(false))
      .once("listening", () => server.close(() => resolve(true)))
      .listen(port);
  });
}

async function portFor(checkout) {
  if (checkout === worktrees(checkout)[0].path) return MAIN_PORT;
  const registry = portRegistry();
  if (registry.ports[checkout]) return registry.ports[checkout];
  const taken = new Set(Object.values(registry.ports));
  for (let port = FIRST; port <= LAST; port++) {
    if (taken.has(port) || !(await isFree(port))) continue;
    registry.ports[checkout] = port;
    registry.save();
    return port;
  }
  throw new Error(`no free port between ${FIRST} and ${LAST}; run \`npm run cleanup\` to release old ones`);
}

const args = process.argv.slice(2);
const checkout = git(["rev-parse", "--show-toplevel"]);
const port = await portFor(checkout);

if (args.includes("--print-port")) {
  console.log(port);
  process.exit(0);
}

if (!(await isFree(port))) {
  console.error(`Port ${port} is in use. Is this checkout's dev server already running? It's at http://localhost:${port}`);
  process.exit(1);
}

console.log(`Dev server for ${checkout} → http://localhost:${port}`);
const next = spawn(join(checkout, "node_modules", ".bin", "next"), ["dev", "-p", String(port), ...args], {
  cwd: checkout,
  stdio: "inherit",
});
next.on("error", (e) => {
  console.error(`Couldn't start next (${e.message}). Run \`npm install\` in ${checkout} first.`);
  process.exit(1);
});
next.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
