import type { ChecklistItem, DeviceKind } from "./types";

/**
 * The setup steps that need this kind of device. A computer gets the connector, and the Chrome
 * extension only while Applications is on (it saves job postings there). A phone gets the Home
 * Screen and notifications.
 */
export function checklistItems(kind: DeviceKind, applicationsOn: boolean): ChecklistItem[] {
  if (kind === "phone") return ["home_screen", "notifications"];
  return applicationsOn ? ["connector", "extension"] : ["connector"];
}
