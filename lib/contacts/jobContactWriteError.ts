// No "use client": pure, so it's unit tested.

import type { ContactWrite } from "./parseContactWrite";

/** What to show when a contacts write from a job page didn't save, or null when it did. */
export function jobContactWriteError(w: ContactWrite): string | null {
  switch (w.status) {
    case "saved":
      return null;
    case "already_linked":
      return "Already linked to this job.";
    case "not_found":
      return "That contact or job is no longer there. Reload and try again.";
    case "invalid":
      return w.detail;
    case "unavailable":
      return "Contacts aren’t set up on this database yet.";
    case "failed":
      return "Couldn’t save. Try again.";
  }
}
