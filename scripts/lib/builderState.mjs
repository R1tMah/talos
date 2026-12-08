import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * What a builder's worktree says about it, from the files `npm run builder` keeps in its
 * gitignored .builder/ folder: the Claude process id and the stream-json log of its runs.
 */
export function builderState(worktree) {
  const dir = join(worktree, ".builder");
  if (!existsSync(dir)) return null;

  const pid = Number(readOr(join(dir, "pid"), "")) || null;
  let running = false;
  if (pid) {
    try {
      process.kill(pid, 0);
      running = true;
    } catch {
      // No such process: the run ended.
    }
  }

  let sessionId = null;
  let result = null;
  for (const line of readOr(join(dir, "log.jsonl"), "").split("\n")) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue; // stderr noise, or a line still being written
    }
    if (event.session_id) sessionId = event.session_id;
    if (event.type === "result") result = event;
    else if (event.type === "system" && event.subtype === "init") result = null; // a newer run started
  }
  return { dir, pid, running, sessionId, result };
}

function readOr(file, fallback) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return fallback;
  }
}
