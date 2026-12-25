// No "use client": pure, so it's unit tested.

import type { OpportunityChoice } from "../interviews/OpportunityChoice";

/**
 * The job an entry's stored opportunity id belongs to now. The id is the opportunity's when it
 * was written; an application that later gained an earlier to-apply row has a new opportunity
 * id, so any of the job's record ids matches. Null: not linked, or the job was removed.
 */
export function prepJobOf(storedId: string | null, jobs: readonly OpportunityChoice[]): OpportunityChoice | null {
  if (!storedId) return null;
  return jobs.find((j) => j.ids.includes(storedId)) ?? null;
}
