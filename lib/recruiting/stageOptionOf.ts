import type { ClosureReason, OpportunityStage } from "../opportunity/OpportunityV1";
import { STAGE_OPTIONS, type StageOption } from "./STAGE_OPTIONS";

/** The picker's option for a stage and closure reason, or null for no stage (unclassified) or 'saved'. */
export function stageOptionOf(stage: OpportunityStage | null, closureReason: ClosureReason | null): StageOption | null {
  return STAGE_OPTIONS.find((o) => o.stage === stage && o.closureReason === (stage === "closed" ? closureReason : null)) ?? null;
}
