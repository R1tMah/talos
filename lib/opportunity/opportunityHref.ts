import type { OpportunityV1 } from "./OpportunityV1";

/**
 * An opportunity's page, on the routes that already exist: its application's once applied,
 * else its to-apply row's. Old links to either keep working, since neither route changes.
 */
export const opportunityHref = (o: Pick<OpportunityV1, "applicationId" | "toApplyId">) =>
  o.applicationId ? `/tabs/applications/${o.applicationId}` : `/tabs/applications/to-apply/${o.toApplyId}`;
