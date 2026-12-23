import type { ClosureReason } from "../opportunity/OpportunityV1";

/** A closure reason in words; "none" is a closed status the user gave no reason. */
export const CLOSURE_LABELS: Record<ClosureReason | "none", string> = {
  rejected: "Rejected", withdrawn: "Withdrawn", accepted: "Accepted", no_response: "No response", none: "No reason given",
};
