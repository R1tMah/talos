"use client";

import { revertAll, showToast, undo } from "../undo";
import type { DocumentWriteSaved } from "./parseDocumentWrite";

/**
 * "Saved: <text> · Undo" for a library write. A write that changed several rows (a version
 * that became the working copy, a create with its first file) is undone as one, newest first.
 * Nothing changed (no action): no toast. The text is the caller's, so it can name what the
 * user sees; the Undo toast's own description stays by kind (lib/actionText.ts).
 */
export function announceDocumentWrite(text: string, w: DocumentWriteSaved) {
  const main = w.actionId;
  if (!main) return;
  const all = [...w.actionIds].reverse();
  const run = all.length > 1 ? () => void revertAll(all, main, text) : () => void undo(main);
  showToast({ text: `Saved: ${text}`, action: { label: "Undo", run } });
}
