/** A job an event or a preparation entry can be linked to: `recordId` is what the write functions take (its application, else its to-apply row). */
export interface OpportunityChoice {
  id: string;
  recordId: string;
  /** Picker wording: "Organization, role", with "(saved)" or "(closed)". */
  label: string;
  /** Plain name for a line about it: "Organization · Role". */
  name: string;
  organization: string;
  /** Every id a row may have stored for it: the opportunity's, its application's, its to-apply row's (prepJobOf). */
  ids: readonly string[];
  /** Its page (opportunityHref). */
  href: string;
}
