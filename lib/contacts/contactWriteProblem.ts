// No "use client": pure, so it's unit tested.

import type { ContactWrite } from "./parseContactWrite";

/** What a write that didn't save says on screen. Never names a person. */
export function contactWriteProblem(w: Exclude<ContactWrite, { status: "saved" }>) {
  switch (w.status) {
    case "invalid": return w.detail;
    case "not_found": return "That was removed meanwhile.";
    case "already_linked": return "Already linked to that job.";
    case "unavailable": return "Contacts aren’t available yet.";
    default: return "Couldn’t save. Try again.";
  }
}
