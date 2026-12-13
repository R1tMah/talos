import type { ChecklistItem, DeviceKind } from "./types";

/**
 * The setup steps that need this kind of device. A computer gets the connector (not while the
 * owner has the user's AI off: the connector refuses them), and the Chrome extension only while
 * Applications is on (it saves job postings there). A phone gets the Home Screen and
 * notifications.
 */
export function checklistItems(kind: DeviceKind, applicationsOn: boolean, aiOff = false): ChecklistItem[] {
  if (kind === "phone") return ["home_screen", "notifications"];
  const items: ChecklistItem[] = aiOff ? [] : ["connector"];
  return applicationsOn ? [...items, "extension"] : items;
}
