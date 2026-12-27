import type { PrivateJournals } from "./PrivateJournals";
import { seasonIntroSwitch } from "./seasonIntroSwitch";

/**
 * What the Seasons intro's button does: turn private journals on (the passkey prompt needs this
 * tap), or go on to the season form. The owner's preview never turns anything on, and once a
 * recovery key is showing the button is Continue.
 */
export function seasonIntroTap({ status, preview, on, shownKey }: {
  status: PrivateJournals["status"];
  preview: boolean;
  on: boolean;
  shownKey: boolean;
}): "turn_on" | "continue" {
  if (shownKey || preview || !on) return "continue";
  return seasonIntroSwitch(status) === "editable" ? "turn_on" : "continue";
}
