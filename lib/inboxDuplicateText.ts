// No "use client": pure, so it's unit tested.

import type { PendingUpdate } from "./inbox";

/**
 * The banner's duplicate line for an update that would add an application (contract §3): every
 * possible match, named, so the user decides before tapping Yes. Null when there's nothing to say.
 */
export function inboxDuplicateText(u: Pick<PendingUpdate, "application_id" | "duplicates">): string | null {
  if (u.application_id || u.duplicates === undefined) return null;
  if (u.duplicates === null) return "Couldn't check Applications and your to-apply list for a duplicate.";
  if (!u.duplicates.length) return null;
  const names = u.duplicates.map((m) => `${m.company} · ${m.position} (${m.kind === "application" ? "in Applications" : "to apply"})`);
  return `May already be tracked: ${names.join("; ")}. Yes still adds a new application.`;
}
