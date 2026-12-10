import { fmtDay } from "../date";
import { clip } from "./clip";
import type { PushPayload } from "./types";

export interface OverdueItem {
  id: string;
  label: string; // the reminder's own words
  due: string;
  url: string; // its job's page when it's an application's reminder, else Home's reminders
}

/**
 * One notification for every overdue item due this tick: "Overdue" with the item, or
 * "3 overdue" listing them. All share one tag, so a repeat replaces the last one.
 */
export function overduePayload(items: OverdueItem[]): PushPayload {
  if (items.length === 1) {
    const [i] = items;
    return { title: "Overdue", body: `${clip(i.label, 120)} (due ${fmtDay(i.due)})`, tag: "overdue", url: i.url };
  }
  return { title: `${items.length} overdue`, body: clip(items.map((i) => clip(i.label, 40)).join(", "), 200), tag: "overdue", url: "/tabs" };
}
