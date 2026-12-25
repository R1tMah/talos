import type { NewOpportunity } from "../recruiting/addOpportunity";
import type { Capture } from "./Capture";

/** The Add opportunity sheet's save, from its capture and the fields only the sheet has. */
export function newOpportunityOf(c: Capture, extra: { applied: boolean; date: string; status: string; notes: string }): NewOpportunity {
  return {
    company: c.employer, position: c.role, link: c.url, jobDescription: c.description,
    location: c.location, employmentType: c.employmentType, ...extra,
  };
}
