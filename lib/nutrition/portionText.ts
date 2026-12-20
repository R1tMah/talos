import type { LogEntry } from "@/lib/nutritionData";
import { grams } from "./grams";

/** "1.5 serving", or "" for an entry without portions. */
export const portionText = (e: Pick<LogEntry, "portions" | "unit">) =>
  e.portions == null ? "" : `${grams(e.portions)} ${e.unit ?? "serving"}`;
