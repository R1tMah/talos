/** "8:47 AM" from "08:47", or from an ISO time's own wall clock ("2026-12-09T08:47:00-05:00"), with no timezone math. */
export function wallClock(t: string): string {
  const hm = t.length > 5 ? t.slice(11, 16) : t;
  const h = Number(hm.slice(0, 2));
  return `${h % 12 || 12}:${hm.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}
