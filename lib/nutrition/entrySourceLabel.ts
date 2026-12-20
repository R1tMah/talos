import type { LogEntry } from "@/lib/nutritionData";

/** Where an entry came from, in words. A typed entry with portions was logged from a saved food. */
export function entrySourceLabel(e: Pick<LogEntry, "source" | "portions">): string {
  if (e.source === "saved_meal") return "Saved meal";
  if (e.source === "photo_estimate") return "Estimate";
  return e.portions != null ? "Food" : "Typed";
}
