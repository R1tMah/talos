// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";

/** "3 sessions · last Dec 10". `entries` newest first, as the log reads them. */
export function prepSummary(entries: readonly { date: string }[]) {
  if (!entries.length) return "Nothing logged";
  return `${entries.length} ${entries.length === 1 ? "session" : "sessions"} · last ${fmtDay(entries[0].date)}`;
}
