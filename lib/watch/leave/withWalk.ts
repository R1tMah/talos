import { addDays } from "./addDays";

/** When you'd be at the stop: the leave time plus the walk, rolling past midnight into the next day. */
export function withWalk(date: string, hhmm: string, walkMinutes: number): { date: string; time: string } {
  const total = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + Math.max(0, Math.round(walkMinutes || 0));
  const pad = (n: number) => String(n).padStart(2, "0");
  const mins = total % 1440;
  return { date: addDays(date, Math.floor(total / 1440)), time: `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}` };
}
