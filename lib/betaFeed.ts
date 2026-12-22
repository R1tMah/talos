import type { BetaCandidate, BetaEntry } from "./betaCandidatesData";
import { betaDayOf } from "./betaDayOf";
import { betaGroupByDay } from "./betaGroupByDay";
import { betaNewestFirst } from "./betaNewestFirst";
import type { BetaAccounts } from "./useBetaAccounts";

export interface BetaFeedItem {
  key: string;
  date: string;
  approx: boolean;
  at: string;
  body: string;
  candidate: BetaCandidate;
  inApp: boolean;
}

/** All feedback across people, entries and their linked accounts' in-app messages, newest first by day. */
export function betaFeed(candidates: BetaCandidate[], entries: BetaEntry[], accounts: BetaAccounts | null) {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const items: BetaFeedItem[] = [];
  for (const e of entries) {
    const candidate = byId.get(e.candidateId);
    if (candidate && e.kind === "feedback") items.push({ key: e.id, date: e.notedOn, approx: e.dateApprox, at: e.createdAt, body: e.body, candidate, inApp: false });
  }
  if (accounts) {
    const byUser = new Map<string, BetaCandidate>();
    for (const c of candidates) {
      const userId = c.accountEmail ? accounts.byEmail[c.accountEmail]?.userId : null;
      if (userId && !byUser.has(userId)) byUser.set(userId, c);
    }
    for (const f of accounts.inApp) {
      const candidate = byUser.get(f.userId);
      if (candidate) items.push({ key: f.id, date: betaDayOf(f.createdAt), approx: false, at: f.createdAt, body: f.message, candidate, inApp: true });
    }
  }
  return betaGroupByDay(items.sort(betaNewestFirst));
}
