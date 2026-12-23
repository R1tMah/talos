import type { ClosureReason, OpportunityStage } from "@/lib/opportunity/OpportunityV1";
import { CLOSURE_LABELS } from "./CLOSURE_LABELS";

const OPEN: Record<Exclude<OpportunityStage, "closed">, string> = {
  saved: "Saved · not applied yet",
  applied: "Applied · waiting to hear back",
  assessment: "In progress · assessment or screening",
  interview: "In progress · interviewing",
  offer: "In progress · offer",
};

/**
 * Where an opportunity stands, in plain, profession-neutral words, led by the list group it sits in.
 * Null stage: the user hasn't given this status one.
 */
export function stageWords(stage: OpportunityStage | null, reason: ClosureReason | null): string {
  if (stage === null) return "Unclassified · no stage set for this status";
  if (stage === "closed") return reason ? `Closed · ${CLOSURE_LABELS[reason].toLowerCase()}` : "Closed";
  return OPEN[stage];
}
