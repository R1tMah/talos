import type { ClosureReason, OpportunityStage } from "@/lib/opportunity/OpportunityV1";

const CLOSED: Record<ClosureReason, string> = {
  rejected: "Closed · not selected",
  withdrawn: "Closed · withdrew",
  accepted: "Closed · accepted",
  no_response: "Closed · no response",
};

const OPEN: Record<Exclude<OpportunityStage, "closed">, string> = {
  saved: "Saved · not applied yet",
  applied: "Applied · waiting to hear back",
  assessment: "In progress · assessment or screening",
  interview: "In progress · interviewing",
  offer: "Offer open",
};

/** Where an opportunity stands, in plain, profession-neutral words. Null stage: the user hasn't given this status one. */
export function stageWords(stage: OpportunityStage | null, reason: ClosureReason | null): string {
  if (stage === null) return "No stage set for this status";
  if (stage === "closed") return reason ? CLOSED[reason] : "Closed";
  return OPEN[stage];
}
