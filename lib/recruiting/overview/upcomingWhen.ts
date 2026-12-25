// No "use client": pure, so it's unit tested.

import { followUpDue } from "../../contacts/followUpDue";
import { formatEventDay } from "../../interviews/formatEventDay";
import { formatEventTime } from "../../interviews/formatEventTime";
import type { UpcomingItem } from "./UpcomingItem";

/**
 * When an Upcoming row is: a timed event in the user's zone (the list is ordered by it), a
 * date-only one by its day, and a reminder as the Reminders screen words it ("Due today").
 */
export function upcomingWhen(item: Pick<UpcomingItem, "kind" | "day" | "startsAt" | "timeZone">, userZone: string | null, today: string): string {
  if (item.kind !== "event") return followUpDue(item.day, today);
  if (item.startsAt) return formatEventTime(item.startsAt, userZone ?? item.timeZone ?? "UTC");
  return item.day === today ? "Today" : formatEventDay(item.day);
}
