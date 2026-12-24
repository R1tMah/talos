// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "./InterviewEvent";
import { orderRounds } from "./orderRounds";

/**
 * One opportunity's events, in round order. `opportunityId` is the contract §4 id (the job
 * page has it as OpportunityV1.id), so a saved job's events stay with it after applying.
 */
export const eventsOfOpportunity = (events: readonly InterviewEvent[], opportunityId: string) =>
  orderRounds(events.filter((e) => e.opportunityId === opportunityId));
