import { parseDuration } from "@/lib/duration";

/** "28:14" -> 28.23, "1:02:05" -> 62.08, "1h 13m" -> 73, "20 minutes" -> 20. Null when unreadable. */
export function parseMinutes(t: string | null): number | null {
  const secs = t ? parseDuration(t) : null;
  return secs == null ? null : Math.round((secs / 60) * 100) / 100;
}
