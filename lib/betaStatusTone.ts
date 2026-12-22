import type { BetaCandidateStatus } from "./betaCandidatesData";

/** The Tag tone for each status. */
export const BETA_STATUS_TONE: Record<BetaCandidateStatus, string> = {
  candidate: "",
  invited: "tag-2",
  active: "tag-1",
  passed: "tag-outline",
};
