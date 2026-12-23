import type { OpportunityFilter } from "./OpportunityFilter";

/** The default view: every open opportunity, nothing else narrowed. */
export const NO_FILTER: OpportunityFilter = { view: "open", q: "", jd: false, organization: "", role: "", from: "", to: "", dateOn: "captured" };
