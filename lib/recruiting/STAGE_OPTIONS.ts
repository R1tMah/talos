import type { ClosureReason, OpportunityStage } from "../opportunity/OpportunityV1";
import { CLOSURE_LABELS } from "./CLOSURE_LABELS";

/** One choice in a status's stage picker: a stage (§3 of the contract, never 'saved') and, for closed, why. */
export interface StageOption {
  /** Stable value for a <select>: the stage, or "closed:<reason>". */
  id: string;
  label: string;
  stage: Exclude<OpportunityStage, "saved">;
  closureReason: ClosureReason | null;
}

/** Every stage a status can have, in plain words, in the order the picker lists them. */
export const STAGE_OPTIONS: readonly StageOption[] = [
  { id: "applied", label: "Applied", stage: "applied", closureReason: null },
  { id: "assessment", label: "Assessment", stage: "assessment", closureReason: null },
  { id: "interview", label: "Interview", stage: "interview", closureReason: null },
  { id: "offer", label: "Offer", stage: "offer", closureReason: null },
  { id: "closed:rejected", label: `Closed — ${CLOSURE_LABELS.rejected.toLowerCase()}`, stage: "closed", closureReason: "rejected" },
  { id: "closed:withdrawn", label: `Closed — ${CLOSURE_LABELS.withdrawn.toLowerCase()}`, stage: "closed", closureReason: "withdrawn" },
  { id: "closed:accepted", label: `Closed — ${CLOSURE_LABELS.accepted.toLowerCase()}`, stage: "closed", closureReason: "accepted" },
  { id: "closed:no_response", label: `Closed — ${CLOSURE_LABELS.no_response.toLowerCase()}`, stage: "closed", closureReason: "no_response" },
  { id: "closed", label: "Closed — other", stage: "closed", closureReason: null },
];
