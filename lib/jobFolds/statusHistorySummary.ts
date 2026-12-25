// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";
import type { HistoryEntry } from "../recruiting/statusHistory";

/** "Applied Dec 2 · 2 changes": when it was applied (or saved, before that), and how often its status moved since. */
export function statusHistorySummary(history: readonly HistoryEntry[]) {
  const start = history.find((e) => e.kind === "applied") ?? history.find((e) => e.kind === "saved");
  const changes = history.filter((e) => e.kind === "status").length;
  return [
    start && `${start.kind === "applied" ? "Applied" : "Saved"} ${fmtDay(start.date)}`,
    changes > 0 && `${changes} ${changes === 1 ? "change" : "changes"}`,
  ].filter(Boolean).join(" · ");
}
