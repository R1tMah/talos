import type { ChecklistFacts } from "./ChecklistFacts";
import type { ChecklistItem } from "./types";

/**
 * What this device sees as done that isn't saved in `onboarding.checklist_done` yet, so the
 * single source of truth stays in sync across devices (phone: Home Screen and notifications;
 * computer: live extension token and connector writes).
 */
export function freshTicks(
  seen: Pick<ChecklistFacts, "standalone" | "pushOn"> & Partial<Pick<ChecklistFacts, "extensionToken" | "connectorUsed">>,
  saved: readonly ChecklistItem[],
): ChecklistItem[] {
  const fresh: ChecklistItem[] = [];
  if (seen.standalone && !saved.includes("home_screen")) fresh.push("home_screen");
  if (seen.pushOn && !saved.includes("notifications")) fresh.push("notifications");
  if (seen.extensionToken && !saved.includes("extension")) fresh.push("extension");
  if (seen.connectorUsed && !saved.includes("connector")) fresh.push("connector");
  return fresh;
}
