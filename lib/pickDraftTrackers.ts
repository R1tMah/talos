import type { DashboardDraft } from "./dashboardDraft";

/**
 * The tracker picker's switches on a draft: of the trackers in `among`, those in `on` are shown
 * and the rest archived; any other archived tracker stays as it is. Unlike setDraftArchived's
 * restore, nothing moves: a tracker switched off and back on returns to the place it had, in its
 * group or section, which is what a picker beside the live dashboard should look like.
 */
export function pickDraftTrackers(draft: DashboardDraft, on: readonly string[], among: readonly string[]): DashboardDraft {
  const archived = [...new Set([...draft.archived.filter((t) => !among.includes(t)), ...among.filter((t) => !on.includes(t))])].sort();
  return archived.join() === draft.archived.join() ? draft : { ...draft, archived };
}
