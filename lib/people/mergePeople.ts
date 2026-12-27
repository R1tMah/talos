import { betaDayOf } from "@/lib/betaDayOf";
import { betaLastActivity } from "@/lib/betaLastActivity";
import type { Invite } from "@/lib/invites/addInvite";
import type { OverviewUser } from "./OverviewUser";
import type { PeopleData } from "./PeopleData";
import type { Person } from "./Person";
import { deriveStage } from "./deriveStage";

const lower = (email: string | null | undefined) => email?.trim().toLowerCase() || null;

/**
 * One row per person: each candidate, then each invite and each account no candidate's account
 * email claims, matched by lowercased email. Two candidates linked to the same email both show
 * its invite and account. Newest activity first.
 */
export function mergePeople(data: PeopleData): Person[] {
  const invites = new Map<string, Invite>();
  for (const i of data.invites) if (!invites.has(lower(i.email)!)) invites.set(lower(i.email)!, i);
  const users = new Map<string, OverviewUser>();
  for (const u of data.users) if (lower(u.email) && !users.has(lower(u.email)!)) users.set(lower(u.email)!, u);
  const aiOff = new Set(data.aiOff);
  const claimed = new Set<string>();
  const people: Person[] = [];

  const add = (key: string, email: string | null, candidate: Person["candidate"], invite: Invite | null, user: OverviewUser | null) => {
    const inApp = user ? data.accounts.inApp.filter((f) => f.userId === user.user_id) : [];
    const activity = candidate ? betaLastActivity(candidate, data.entries, inApp) : { last: null, sortKey: "" };
    const days = [activity.sortKey.slice(0, 10), invite && betaDayOf(invite.invited_at), user && betaDayOf(user.last_active_at ?? user.joined_at)];
    const latest = days.filter((d): d is string => !!d).sort().at(-1) ?? "";
    const name = candidate?.name ?? email ?? "Account with no email";
    people.push({
      key,
      name,
      email,
      candidate,
      invite,
      user,
      activity: !user ? [] : data.activity && data.activity.filter((a) => a.user_id === user.user_id),
      self: !!user && user.user_id === data.me,
      aiOff: user ? aiOff.has(user.user_id) : invite?.ai_enabled === false,
      stage: deriveStage(candidate, invite, user),
      feedback: (candidate ? data.entries.filter((e) => e.candidateId === candidate.id && e.kind === "feedback").length : 0) + inApp.length,
      last: activity.last,
      sortKey: `${latest} ${candidate?.createdAt ?? invite?.invited_at ?? user?.joined_at ?? ""}`,
    });
  };

  for (const c of data.candidates) {
    const email = lower(c.accountEmail);
    if (email) claimed.add(email);
    add(c.id, email, c, email ? invites.get(email) ?? null : null, email ? users.get(email) ?? null : null);
  }
  for (const [email, i] of invites) {
    if (claimed.has(email)) continue;
    claimed.add(email);
    add(email, email, null, i, users.get(email) ?? null);
  }
  for (const u of data.users) {
    const email = lower(u.email);
    if (email && claimed.has(email)) continue;
    if (email) claimed.add(email);
    add(email ?? u.user_id, email, null, null, u);
  }
  return people.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
}
