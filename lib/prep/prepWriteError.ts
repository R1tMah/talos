// No "use client": pure, so it's unit tested.

import type { LoggedWrite } from "../recruiting/parseLoggedWrite";

/** What a sheet says when a preparation write didn't save. The function's own sentence when it gave one. */
export function prepWriteError(w: Exclude<LoggedWrite, { status: "saved" }>, noun = "entry"): string {
  switch (w.status) {
    case "invalid": return w.detail;
    case "conflict": return "You already have an activity with that name.";
    case "not_found": return `That ${noun} was removed meanwhile, or the job is gone.`;
    case "unavailable": return "Preparation isn’t available yet.";
    default: return "Couldn’t save. Try again.";
  }
}
