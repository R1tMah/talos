import type { OpportunityV1 } from "../opportunity/OpportunityV1";

/**
 * An opportunity as the Applications list shows it, plus its application's resume name (search
 * covers it) and when its current record was made (orders a day's rows, newest first).
 */
export type OpportunityRow = OpportunityV1 & { resume: string | null; created: string };
