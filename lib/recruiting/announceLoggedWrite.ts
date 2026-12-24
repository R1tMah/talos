"use client";

import { revertAll, showToast, undo } from "../undo";
import type { LoggedWriteSaved } from "./parseLoggedWrite";

/**
 * "Saved: <text> · Undo" for a 9E write. A write that changed several rows (a reschedule moves
 * the callback's day, the event, its history and its reminder) is undone as one, newest first.
 * Nothing changed: no toast. The text is the caller's, so it can name what the user sees; the
 * Undo toast's own description stays neutral (lib/actionText.ts).
 */
export function announceLoggedWrite(text: string, w: LoggedWriteSaved) {
  const main = w.actionId;
  if (!main) return;
  const all = [...w.actionIds].reverse();
  const run = all.length > 1 ? () => void revertAll(all, main, text) : () => void undo(main);
  showToast({ text: `Saved: ${text}`, action: { label: "Undo", run } });
}
