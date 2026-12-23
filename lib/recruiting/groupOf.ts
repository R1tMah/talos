import type { OpportunityStage } from "../opportunity/OpportunityV1";
import type { OpportunityGroup } from "./OpportunityGroup";

export function groupOf(stage: OpportunityStage | null): OpportunityGroup {
  if (stage === "assessment" || stage === "interview" || stage === "offer") return "in_progress";
  return stage ?? "unclassified";
}
