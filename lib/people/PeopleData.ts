import type { BetaAccounts } from "@/lib/betaAccounts";
import type { BetaCandidate, BetaEntry } from "@/lib/betaCandidatesData";
import type { Invite } from "@/lib/invites/addInvite";
import type { ActivityRow } from "./ActivityRow";
import type { OverviewUser } from "./OverviewUser";

/** Everything People reads, in one load: candidates, invites and accounts, not yet merged. */
export interface PeopleData {
  candidates: BetaCandidate[];
  entries: BetaEntry[];
  /** Live invites, newest first. */
  invites: Invite[];
  /** Every account, with Claude usage over the last 30 days. */
  users: OverviewUser[];
  /** Every account's live entries per tracker; null when the read failed (prod lacks it until ship). */
  activity: ActivityRow[] | null;
  /** User ids whose AI is off (account_access.ai_enabled). */
  aiOff: string[];
  /** The owner's user id. */
  me: string | null;
  accounts: BetaAccounts;
}
