import { fmtDay, fmtDow } from "@/lib/date";
import type { WeekSummary } from "./weekSummary";

/** "This week, Mon–Thu" while the week is under way (so it never reads as complete), else "Week of Dec 14". */
export function weekLabel(week: Pick<WeekSummary, "start" | "end" | "current">): string {
  if (!week.current) return `Week of ${fmtDay(week.start)}`;
  return week.start === week.end ? `This week, ${fmtDow(week.start)}` : `This week, ${fmtDow(week.start)}–${fmtDow(week.end)}`;
}
