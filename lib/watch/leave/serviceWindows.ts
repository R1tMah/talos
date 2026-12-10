import { addDays } from "./addDays";

/**
 * The MBTA schedule queries for being at a stop at a wall-clock time. Trains after midnight
 * belong to the previous service day, listed as "24:41", so a time before 3 AM asks that day
 * first, then the new day for the first trains of the morning.
 */
export function serviceWindows(date: string, time: string): { date: string; minTime: string }[] {
  const h = Number(time.slice(0, 2));
  if (h >= 3) return [{ date, minTime: time }];
  return [{ date: addDays(date, -1), minTime: `${h + 24}:${time.slice(3, 5)}` }, { date, minTime: time }];
}
