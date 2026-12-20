import type { ChecklistItem, DeviceKind } from "./types";

/**
 * The setup steps that need this kind of device: a phone gets the Home Screen and
 * notifications. A computer gets none: Claude or Gemini and the Chrome add-on are optional,
 * offered in Settings > Integrations and on the Applications screen, never as setup steps.
 * Their ticks are still saved (freshTicks, tickConnector) and read there as "Connected".
 */
export function checklistItems(kind: DeviceKind): ChecklistItem[] {
  return kind === "phone" ? ["home_screen", "notifications"] : [];
}
