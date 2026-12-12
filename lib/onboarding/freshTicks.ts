import type { ChecklistFacts } from "./ChecklistFacts";
import type { ChecklistItem } from "./types";

/**
 * What a phone should save as ticked: what only it can see (installed, notifications on)
 * that isn't saved yet. The computer's checklist has no other way to know.
 */
export function freshTicks(seen: Pick<ChecklistFacts, "standalone" | "pushOn">, saved: readonly ChecklistItem[]): ChecklistItem[] {
  const fresh: ChecklistItem[] = [];
  if (seen.standalone && !saved.includes("home_screen")) fresh.push("home_screen");
  if (seen.pushOn && !saved.includes("notifications")) fresh.push("notifications");
  return fresh;
}
