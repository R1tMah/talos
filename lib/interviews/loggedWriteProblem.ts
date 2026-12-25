// No "use client": pure, so it's unit tested.

import type { LoggedWrite } from "../recruiting/parseLoggedWrite";

/** What to show when an event write didn't save, or null when it did. The function's own sentence for `invalid`. */
export function loggedWriteProblem(w: LoggedWrite): string | null {
  switch (w.status) {
    case "saved": return null;
    case "invalid": return w.detail;
    case "not_found": return "Not found. It may have been removed.";
    case "unavailable": return "This needs a database update that isn’t here yet.";
    default: return "Failed";
  }
}
