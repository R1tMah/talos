// No "use client": pure, so it's unit tested.

import type { LinkedOpportunity } from "./Contact";

/**
 * The linked job a stored opportunity id is about, matching any of its ids: a conversation saved
 * while the job was a saved role still finds it once applied for. Undefined when the job isn't
 * among the contact's links (unlinked since, or removed).
 */
export const jobForOpportunity = (storedId: string | null, jobs: readonly LinkedOpportunity[]) =>
  storedId ? jobs.find((j) => j.opportunityId === storedId || j.applicationId === storedId || j.toApplyId === storedId) : undefined;
