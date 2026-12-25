// No "use client": pure, so it's unit tested.

import type { LoggedWrite } from "./parseLoggedWrite";

/**
 * What a sheet says when an event or preparation write didn't save, or null when it did: the
 * function's own sentence for `invalid`, else one plain line. `noun` names what was being saved.
 */
export function loggedWriteProblem(w: Exclude<LoggedWrite, { status: "saved" }>, noun?: string): string;
export function loggedWriteProblem(w: LoggedWrite, noun?: string): string | null;
export function loggedWriteProblem(w: LoggedWrite, noun = "event"): string | null {
  switch (w.status) {
    case "saved": return null;
    case "invalid": return w.detail;
    case "conflict": return `You already have an ${noun} with that name.`;
    case "not_found": return `That ${noun} was removed meanwhile, or the job is gone.`;
    case "unavailable": return "This needs a database update that isn’t here yet.";
    default: return "Couldn’t save. Try again.";
  }
}
