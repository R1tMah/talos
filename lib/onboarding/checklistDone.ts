import type { ChecklistFacts } from "./ChecklistFacts";
import type { ChecklistItem } from "./types";

/** Whether an item is done: ticked on some device, or seen done just now. */
export function checklistDone(item: ChecklistItem, f: ChecklistFacts): boolean {
  if (f.saved.includes(item)) return true;
  switch (item) {
    case "home_screen":
      return f.standalone === true;
    case "notifications":
      return f.pushOn === true;
    case "extension":
      return f.extensionToken;
    case "connector":
      return f.connectorUsed;
  }
}
