/** A job the link picker offers. `recordId` is any of its record ids, which is what linking takes. */
export interface OpportunityChoice {
  opportunityId: string;
  recordId: string;
  organization: string;
  role: string;
  stage: string | null;
  capturedOn: string | null;
}
