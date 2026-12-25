import type { DuplicateMatch } from "./capture/findCaptureDuplicates";

/** The import preview's flag for a row that may already be there, beyond the Skip/Replace matches. */
export function importDuplicateText(m: DuplicateMatch): string {
  const what = `${m.company} · ${m.position}${m.kind === "reminder" ? " (to apply)" : ""}`;
  return m.strength === "exact" ? `Same link as ${what}` : `May be ${what}`;
}
