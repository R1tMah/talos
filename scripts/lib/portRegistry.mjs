import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// Kept outside the repo so every checkout on this machine shares it.
const FILE = join(homedir(), ".talos", "ports.json");

/** The dev-server port each worktree path was given: { "/path/to/worktree": 3001, ... }. */
export function portRegistry() {
  let ports = {};
  try {
    ports = JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    // Missing or unreadable: start empty. The worst case is a worktree getting a new port.
  }
  return {
    ports,
    save() {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE, JSON.stringify(ports, null, 2) + "\n");
    },
  };
}
