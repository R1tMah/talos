import { join } from "node:path";

/**
 * Where `npm run live` keeps its always-on prestaging checkout, and the port it serves on.
 * The port sits above dev.mjs's 3001–3099 so no worktree is ever handed it. cleanup.mjs reads
 * the path too, so it never offers to remove the checkout. TALOS_LIVE_DIR and TALOS_LIVE_PORT
 * point it elsewhere, for testing the update path without touching the real server.
 */
export function liveWorktree(main) {
  return {
    path: process.env.TALOS_LIVE_DIR ?? join(main, ".claude", "worktrees", "prestaging-live"),
    port: Number(process.env.TALOS_LIVE_PORT ?? 3100),
  };
}
