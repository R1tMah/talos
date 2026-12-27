import type { BetaCandidate } from "@/lib/betaCandidatesData";

/** The email to invite a beta candidate with: their linked account email, else Contact when it's an email. */
export function candidateInviteEmail(c: Pick<BetaCandidate, "accountEmail" | "contact">): string {
  if (c.accountEmail) return c.accountEmail;
  const contact = c.contact?.trim().toLowerCase() ?? "";
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact) ? contact : "";
}
