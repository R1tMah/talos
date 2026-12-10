import { addDays } from "./addDays";
import { zonedNow } from "./zonedNow";

/** The day a leave time means: today, or tomorrow when that time has already passed today. */
export function leaveDay(tz: string, now: Date, hhmm: string): { date: string; tomorrow: boolean } {
  const local = zonedNow(tz, now);
  const tomorrow = hhmm < local.time;
  return { date: tomorrow ? addDays(local.date, 1) : local.date, tomorrow };
}
