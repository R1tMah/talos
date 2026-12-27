import type { BetaCandidate } from "@/lib/betaCandidatesData";
import type { Invite } from "@/lib/invites/addInvite";
import type { ActivityRow } from "./ActivityRow";
import type { OverviewUser } from "./OverviewUser";
import type { PersonStage } from "./PersonStage";

/** One row of People: a beta candidate, an invite and an account, matched by lowercased email. */
export interface Person {
  /** Their route under /settings/people: the candidate id, else the email, else the user id. */
  key: string;
  name: string;
  /** Lowercased. Null for a candidate with no account email, or an account without one. */
  email: string | null;
  candidate: BetaCandidate | null;
  invite: Invite | null;
  user: OverviewUser | null;
  /** The account's live entries per tracker: empty with no account, null when they couldn't be read. */
  activity: ActivityRow[] | null;
  /** The owner's own account. */
  self: boolean;
  aiOff: boolean;
  stage: PersonStage;
  /** Feedback entries plus in-app messages. */
  feedback: number;
  /** The latest day anything was noted for them, null when nothing has been. */
  last: string | null;
  /** Sorts by latest activity of any kind (noted, invited, active), newest first. */
  sortKey: string;
}
