import { fromISO, logicalToday } from "@/lib/date";

/** When today's logical day began (4 AM local), as an ISO timestamp: entries since then count as a first log. */
export function startOfToday(now = new Date()): string {
  const d = fromISO(logicalToday(now));
  d.setHours(4);
  return d.toISOString();
}
