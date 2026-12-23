// No "use client": pure, so it's unit tested.

import type { DocumentWrite } from "./parseDocumentWrite";

/** The line to show for a library write that didn't save. */
export function documentWriteError(w: Exclude<DocumentWrite, { status: "saved" }>): string {
  if (w.status === "invalid") return w.detail;
  if (w.status === "not_found") return "It was removed. Reload and try again.";
  return "Couldn't save. Try again.";
}
