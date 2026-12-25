/** A job an event can be linked to: `recordId` is what the write functions take (its application, else its to-apply row). */
export interface OpportunityChoice {
  id: string;
  recordId: string;
  label: string;
  organization: string;
  /** Its page (opportunityHref). */
  href: string;
}
