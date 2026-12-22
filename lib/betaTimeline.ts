import type { BetaCandidate, BetaEntry } from "./betaCandidatesData";
import { betaDayOf } from "./betaDayOf";
import { betaGroupByDay } from "./betaGroupByDay";
import { betaNewestFirst } from "./betaNewestFirst";
import type { BetaAccount, InAppFeedback } from "./useBetaAccounts";

export type BetaEventKind = "feedback" | "update" | "status" | "in_app" | "added" | "invited" | "joined";

export interface BetaEvent {
  key: string;
  kind: BetaEventKind;
  /** YYYY-MM-DD */
  date: string;
  approx: boolean;
  /** When it was recorded, to order a day's events. */
  at: string;
  body: string;
  /** Set for the owner's own entries, which can be edited. */
  entry?: BetaEntry;
  path?: string | null;
}

/**
 * Everything that happened with one person, newest first and grouped by day: their entries,
 * the in-app feedback of their linked account, when they were added, invited and joined.
 */
export function betaTimeline(candidate: BetaCandidate, entries: BetaEntry[], account: BetaAccount | null, inAppFeedback: InAppFeedback[]) {
  const events: BetaEvent[] = entries
    .filter((e) => e.candidateId === candidate.id)
    .map((e) => ({ key: e.id, kind: e.kind, date: e.notedOn, approx: e.dateApprox, at: e.createdAt, body: e.body, entry: e }));
  if (account?.userId) {
    for (const f of inAppFeedback) {
      if (f.userId === account.userId) events.push({ key: f.id, kind: "in_app", date: betaDayOf(f.createdAt), approx: false, at: f.createdAt, body: f.message, path: f.path });
    }
  }
  const at = (kind: BetaEventKind, iso: string, body: string) => events.push({ key: kind, kind, date: betaDayOf(iso), approx: false, at: iso, body });
  at("added", candidate.createdAt, "Added as a beta candidate");
  if (account?.invitedAt) at("invited", account.invitedAt, "Invited");
  if (account?.joinedAt) at("joined", account.joinedAt, "Joined TALOS");
  return betaGroupByDay(events.sort(betaNewestFirst));
}
