import { addDays } from "@/lib/date";
import type { DayTotal } from "@/lib/nutritionData";

export interface WeekDay {
  date: string;
  /** Null when nothing was logged that day. A logged day adding up to 0 kcal is still a total. */
  total: DayTotal | null;
  /** After today: it can't have been logged yet. */
  future: boolean;
}

/** Monday to Sunday of the week starting `start`, each with its total if logged. */
export function weekDays(days: DayTotal[], start: string, today: string): WeekDay[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, total: byDate.get(date) ?? null, future: date > today };
  });
}
