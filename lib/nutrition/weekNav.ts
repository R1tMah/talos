import { addDays, weekStart } from "@/lib/date";

/**
 * The weeks either side of the one starting `start`: no next week once it's this week, and no
 * earlier week before the first logged day's (nothing to see there). `first` is that day, null
 * with nothing logged.
 */
export function weekNav(start: string, today: string, first: string | null): { prev: string | null; next: string | null } {
  return {
    prev: first != null && start > weekStart(first) ? addDays(start, -7) : null,
    next: start < weekStart(today) ? addDays(start, 7) : null,
  };
}
