/** What TALOS knows about the account behind an email: its invite and, once signed up, its user. */
export interface BetaAccount {
  email: string;
  invitedAt: string | null;
  userId: string | null;
  joinedAt: string | null;
  lastActiveAt: string | null;
}

/** A message from the in-app Feedback sheet. */
export interface InAppFeedback {
  id: string;
  userId: string;
  message: string;
  path: string | null;
  createdAt: string;
}

export interface BetaAccounts {
  /** Keyed by lowercased email. */
  byEmail: Record<string, BetaAccount>;
  /** In-app feedback from the users candidates are linked to, newest first. */
  inApp: InAppFeedback[];
}

/** Invites and users matched by lowercased email: an email's earliest invite, and its account. */
export function betaAccounts(
  invites: { email: string; invited_at: string }[],
  users: { user_id: string; email: string | null; joined_at: string; last_active_at: string | null }[],
  inApp: InAppFeedback[],
): BetaAccounts {
  const byEmail: Record<string, BetaAccount> = {};
  const at = (email: string) => (byEmail[email] ??= { email, invitedAt: null, userId: null, joinedAt: null, lastActiveAt: null });
  for (const i of invites) {
    const a = at(i.email.toLowerCase());
    if (!a.invitedAt || i.invited_at < a.invitedAt) a.invitedAt = i.invited_at;
  }
  for (const u of users) {
    if (!u.email) continue;
    Object.assign(at(u.email.toLowerCase()), { userId: u.user_id, joinedAt: u.joined_at, lastActiveAt: u.last_active_at });
  }
  return { byEmail, inApp };
}
