import { betaCandidatesApi } from "@/lib/betaCandidatesData";
import { addInvite, type Invite } from "./addInvite";

export type InviteCandidateResult = { ok: true; invite: Invite } | { ok: false; detail: string };

/**
 * A beta candidate's Invite: invites the email (reusing an invite it already has), links it as
 * their account email, and marks them Invited, in that order, stopping at the first failure.
 * Each step is safe to repeat, so tapping Invite again after a failure finishes the rest.
 */
export async function inviteCandidate(
  candidateId: string,
  email: string,
  aiEnabled: boolean,
  deps = { addInvite, setAccount: betaCandidatesApi.setAccount, setStatus: betaCandidatesApi.setStatus },
): Promise<InviteCandidateResult> {
  const to = email.trim().toLowerCase();
  const invited = await deps.addInvite(to, aiEnabled);
  if (invited.status === "error") return { ok: false, detail: invited.detail };
  const linked = await deps.setAccount(candidateId, to);
  if (linked.status !== "saved") return { ok: false, detail: `Invited ${to}, but couldn't link it to them.` };
  const marked = await deps.setStatus(candidateId, "invited");
  if (marked.status !== "saved") return { ok: false, detail: `Invited and linked ${to}, but couldn't mark them Invited.` };
  return { ok: true, invite: invited.invite };
}
