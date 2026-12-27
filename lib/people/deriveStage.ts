import type { BetaCandidate } from "@/lib/betaCandidatesData";
import type { Invite } from "@/lib/invites/addInvite";
import type { OverviewUser } from "./OverviewUser";
import type { PersonStage } from "./PersonStage";

const FROM_STATUS = { candidate: "candidate", invited: "invited", active: "signed_up" } as const;

/**
 * The furthest of the candidate's stored status and what the data shows: an invite means at
 * least Invited, an account (or a used invite) Signed up. A disabled account and a candidate
 * marked Passed stay that way whatever else is true, so neither hides in a bigger group.
 */
export function deriveStage(candidate: Pick<BetaCandidate, "status"> | null, invite: Pick<Invite, "used_at"> | null, user: Pick<OverviewUser, "disabled_at"> | null): PersonStage {
  if (user?.disabled_at) return "disabled";
  if (candidate?.status === "passed") return "passed";
  if (user || invite?.used_at) return "signed_up";
  const stored = candidate ? FROM_STATUS[candidate.status] : "candidate";
  return invite && stored === "candidate" ? "invited" : stored;
}
