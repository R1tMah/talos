import { inQuietHours } from "./inQuietHours";
import { minutesOf } from "./minutesOf";
import type { Quiet } from "./types";
import { wallHM } from "./wallHM";

const DAY = 86_400_000;
// How late a digest may still go out: covers missed ticks, and keeps the first tick after
// switching the digest on (or a deploy) from sending one for a time long gone.
const GRACE_MS = 2 * 3_600_000;

/** The wall-clock moment, at or after `from`, when the clock next reads `hm`. */
const nextAt = (from: number, hm: string) => {
  const t = Math.floor(from / DAY) * DAY + minutesOf(hm) * 60_000;
  return t < from ? t + DAY : t;
};

/**
 * The digest's key (the local date of its send time) when it should go out now, else null.
 * Due from the digest time until GRACE_MS later, once per key. A digest time inside quiet
 * hours waits for them to end, and its grace counts from then. `wall` is wallClock().
 */
export function digestDue(wall: number, at: string, quiet: Quiet, sent: (key: string) => boolean): string | null {
  let time = nextAt(wall, at);
  if (time > wall) time -= DAY;
  const key = new Date(time).toISOString().slice(0, 10);
  if (sent(key) || inQuietHours(wallHM(wall), quiet)) return null;
  const from = inQuietHours(at, quiet) ? nextAt(time, quiet.end) : time;
  return wall - from < GRACE_MS ? key : null;
}
