import { addDays, weekStart } from "@/lib/date";

/**
 * This week (from Monday), this month and the last 30 days, oldest first. `today` is the calendar
 * date, not the app's 4 AM day: GitHub has already put each commit on a midnight-to-midnight day.
 */
export function commitFigures(days: Record<string, number>, today: string) {
  const since = (from: string) => Object.entries(days).reduce((n, [day, commits]) => (day >= from ? n + commits : n), 0);
  return {
    week: since(weekStart(today)),
    month: since(`${today.slice(0, 7)}-01`),
    last30: Array.from({ length: 30 }, (_, i) => {
      const day = addDays(today, i - 29);
      return { day, commits: days[day] ?? 0 };
    }),
  };
}
