// No "use client": pure, so it's unit tested.

import { formatEventDay } from "./formatEventDay";
import { zonedParts } from "./zonedParts";

/** "Mon, Mar 15, 10:00 EDT": the instant as it reads in `timeZone` (24-hour, like the rest of the app). */
export function formatEventTime(instant: string, timeZone: string) {
  const p = zonedParts(instant, timeZone);
  return `${formatEventDay(p.date)}, ${p.time} ${p.zone}`;
}
