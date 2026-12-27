import type { PrivateJournals } from "./PrivateJournals";

/**
 * The Seasons intro's privacy switch: hidden where the device can't do it (or hasn't said yet),
 * shown as on without a second Face ID when the account already has it (they came Back), and a
 * real switch only while it's off.
 */
export function seasonIntroSwitch(status: PrivateJournals["status"]): "hidden" | "editable" | "already_on" {
  if (status === "off") return "editable";
  if (status === "locked" || status === "unlocked") return "already_on";
  return "hidden";
}
