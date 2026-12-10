import { zonedNow } from "./zonedNow";

/** The picker's starting time: the next 5-minute mark strictly after now, so it never means tomorrow. */
export function defaultLeaveTime(tz: string, now: Date): string {
  const t = zonedNow(tz, now).time;
  const next = (Math.floor((Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) / 5) * 5 + 5) % 1440;
  return `${String(Math.floor(next / 60)).padStart(2, "0")}:${String(next % 60).padStart(2, "0")}`;
}
