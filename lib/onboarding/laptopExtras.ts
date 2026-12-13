import type { ChecklistItem } from "./types";

/**
 * What a phone's last screen says a computer adds. Unlike the checklist (checklistItems), the
 * extension is offered even with Applications off, so the user knows it exists. The connector
 * is left out while the owner has this user's AI off: it refuses them.
 */
export function laptopExtras(aiOff: boolean): ChecklistItem[] {
  return aiOff ? ["extension"] : ["connector", "extension"];
}
