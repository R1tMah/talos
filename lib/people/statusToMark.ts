import type { BetaCandidateStatus } from "@/lib/betaCandidatesData";
import type { Person } from "./Person";

/**
 * The status a candidate's stored one lags behind, offered on their page as one tap ("Mark
 * Active"): Invited once they have an invite, Active once they've signed up. Null when it doesn't lag.
 */
export function statusToMark(p: Pick<Person, "candidate" | "stage">): BetaCandidateStatus | null {
  const stored = p.candidate?.status;
  if (!stored) return null;
  if (p.stage === "signed_up" && (stored === "candidate" || stored === "invited")) return "active";
  if (p.stage === "invited" && stored === "candidate") return "invited";
  return null;
}
