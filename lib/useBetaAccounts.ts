"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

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
  /** In-app feedback from the users behind `linkedEmails`, newest first. */
  inApp: InAppFeedback[];
}

/**
 * Invites and users matched by email, plus the in-app feedback of the users candidates are
 * linked to: owner_user_overview, invites and feedback, three reads for everyone.
 */
export function useBetaAccounts(enabled: boolean, linkedEmails: string[]) {
  const [accounts, setAccounts] = useState<BetaAccounts | null>(null);
  const [failed, setFailed] = useState(false);
  const key = [...new Set(linkedEmails.map((e) => e.toLowerCase()))].sort().join(",");

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    (async () => {
      const db = createClient();
      const [users, invites] = await Promise.all([
        db.rpc("owner_user_overview", { p_since: new Date().toISOString() }),
        db.from("invites").select("email, invited_at").is("deleted_at", null),
      ]);
      if (users.error || invites.error) {
        if (live) setFailed(true);
        return;
      }
      const byEmail: Record<string, BetaAccount> = {};
      const at = (email: string) => (byEmail[email] ??= { email, invitedAt: null, userId: null, joinedAt: null, lastActiveAt: null });
      for (const i of invites.data ?? []) {
        const a = at(i.email.toLowerCase());
        if (!a.invitedAt || i.invited_at < a.invitedAt) a.invitedAt = i.invited_at;
      }
      for (const u of users.data ?? []) {
        if (!u.email) continue;
        Object.assign(at(u.email.toLowerCase()), { userId: u.user_id, joinedAt: u.joined_at, lastActiveAt: u.last_active_at });
      }
      const ids = key ? key.split(",").map((e) => byEmail[e]?.userId).filter((x): x is string => !!x) : [];
      let inApp: InAppFeedback[] = [];
      if (ids.length) {
        const fb = await db
          .from("feedback")
          .select("id, message, path, created_at, user_id")
          .is("deleted_at", null)
          .in("user_id", ids)
          .order("created_at", { ascending: false });
        if (fb.error) {
          if (live) setFailed(true);
          return;
        }
        inApp = fb.data.map((f) => ({ id: f.id, userId: f.user_id, message: f.message, path: f.path, createdAt: f.created_at }));
      }
      if (live) {
        setFailed(false);
        setAccounts({ byEmail, inApp });
      }
    })();
    return () => {
      live = false;
    };
  }, [enabled, key]);

  return { accounts, failed };
}
