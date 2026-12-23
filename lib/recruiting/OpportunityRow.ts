import type { OpportunityV1 } from "../opportunity/OpportunityV1";

/**
 * An opportunity as the Applications list shows it, plus when its current record was made (orders
 * a day's rows, newest first) and its application's resume name: never shown, but a status change
 * through update_application overwrites it, so it's passed back unchanged.
 */
export type OpportunityRow = OpportunityV1 & { resumeName: string | null; created: string };
