import { fmtFullDay, logicalToday } from "./date";
import { weekRange } from "./weekRange";

/**
 * A week's dates for a record read months later: "Dec 21–27" this year, "Dec 1–7, 2025" in
 * another, and both years when the week spans New Year ("Dec 29, 2025–Jan 4, 2026").
 */
export function weekRangeWithYear(start: string, end: string, today = logicalToday()) {
  const year = today.slice(0, 4);
  const sy = start.slice(0, 4);
  const ey = end.slice(0, 4);
  if (sy === year && ey === year) return weekRange(start, end);
  if (sy === ey) return `${weekRange(start, end)}, ${ey}`;
  return `${fmtFullDay(start)}–${fmtFullDay(end)}`;
}
