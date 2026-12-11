import { logicalDateIn } from "../date";
import { wallClock } from "./wallClock";

/**
 * When the logical day `now` falls in began (4 AM in `timeZone`), as an ISO timestamp. Uses
 * the zone's offset at `now`, so on the morning clocks change it's an hour off, which only
 * moves which early-morning entries count for the nudge.
 */
export function logicalDayStart(timeZone: string, now: Date): string {
  const offset = wallClock(timeZone, now) - Math.floor(now.getTime() / 60_000) * 60_000;
  return new Date(Date.parse(`${logicalDateIn(timeZone, now)}T04:00:00Z`) - offset).toISOString();
}
