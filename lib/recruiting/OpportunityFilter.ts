import type { OpportunityGroup } from "./OpportunityGroup";

/**
 * What the Applications list shows. `view` "open" is everything not closed (the default);
 * "all" adds closed. Text filters match ignoring case; dates are YYYY-MM-DD, inclusive, on the
 * captured or applied date (a saved role has no applied date, so it drops out of the latter).
 */
export interface OpportunityFilter {
  view: "open" | "all" | OpportunityGroup;
  q: string;
  /** Also search job descriptions for `q`. */
  jd: boolean;
  organization: string;
  role: string;
  from: string;
  to: string;
  dateOn: "captured" | "applied";
}
