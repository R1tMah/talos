import { minutesOf } from "./minutesOf";
import type { Quiet } from "./types";

/** Whether a wall-clock time ("HH:MM") falls in quiet hours. A window may cross midnight (22:00–08:00). */
export function inQuietHours(hm: string, quiet: Quiet): boolean {
  const t = minutesOf(hm), s = minutesOf(quiet.start), e = minutesOf(quiet.end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}
