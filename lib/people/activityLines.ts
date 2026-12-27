import { betaDayOf } from "@/lib/betaDayOf";
import { fmtDay, fmtFullDay } from "@/lib/date";
import { ACTIVITY_TRACKERS } from "./ACTIVITY_TRACKERS";
import type { ActivityLine } from "./ActivityLine";
import type { ActivityRow } from "./ActivityRow";

/**
 * A person's Activity section: each tracker with live entries, in the app's order (one the list
 * doesn't know goes last, under its key), and the trackers everyone has that have none yet.
 */
export function activityLines(rows: ActivityRow[], today: string): { lines: ActivityLine[]; none: string[] } {
  const byKey = new Map(rows.filter((r) => Number(r.entries) > 0).map((r) => [r.tracker, r]));
  const known = new Set(ACTIVITY_TRACKERS.map((t) => t.key));
  const order = [...ACTIVITY_TRACKERS, ...[...byKey.keys()].filter((k) => !known.has(k)).sort().map((key) => ({ key, label: key, ownerOnly: false }))];
  const lines: ActivityLine[] = [];
  const none: string[] = [];
  for (const t of order) {
    const r = byKey.get(t.key);
    if (r) {
      const day = betaDayOf(r.last_at);
      lines.push({ label: t.label, entries: Number(r.entries), last: day.slice(0, 4) === today.slice(0, 4) ? fmtDay(day) : fmtFullDay(day) });
    } else if (!t.ownerOnly) {
      none.push(t.label);
    }
  }
  return { lines, none };
}
