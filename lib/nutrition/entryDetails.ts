import { fmtDay, fmtDow } from "@/lib/date";
import type { LogEntry } from "@/lib/nutritionData";
import { entrySourceLabel } from "./entrySourceLabel";
import { portionText } from "./portionText";

/** An opened entry's details: "Saved meal · 1.5 serving · Thu Dec 17". */
export function entryDetails(e: Pick<LogEntry, "source" | "portions" | "unit" | "date">): string {
  return [entrySourceLabel(e), portionText(e), `${fmtDow(e.date)} ${fmtDay(e.date)}`].filter(Boolean).join(" · ");
}
