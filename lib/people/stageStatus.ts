import type { BetaCandidateStatus } from "@/lib/betaCandidatesData";
import type { PersonStage } from "./PersonStage";

/** The stored status that matches a stage, for a candidate made from someone already invited or signed up. */
export const stageStatus = (stage: PersonStage): BetaCandidateStatus =>
  stage === "invited" ? "invited" : stage === "signed_up" || stage === "disabled" ? "active" : stage === "passed" ? "passed" : "candidate";
