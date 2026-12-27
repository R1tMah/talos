import { betaAccounts, type InAppFeedback } from "@/lib/betaAccounts";
import { loadBetaData } from "@/lib/betaCandidatesData";
import { createClient } from "@/utils/supabase/client";
import type { PeopleData } from "./PeopleData";

/**
 * People's one load, the same number of reads however many people: candidates and entries,
 * every account with 30 days of Claude usage, live invites, whose AI is off, and then the in-app
 * feedback of the accounts candidates are linked to, and every account's entry counts. Null when
 * any read fails but the counts, which prod's database lacks until the migration ships.
 */
export async function loadPeople(db = createClient()): Promise<PeopleData | null> {
  const [beta, users, invites, access, claims, activity] = await Promise.all([
    loadBetaData(),
    db.rpc("owner_user_overview", { p_since: new Date(Date.now() - 30 * 86_400_000).toISOString() }),
    db.from("invites").select("*").is("deleted_at", null).order("invited_at", { ascending: false }),
    db.from("account_access").select("user_id").eq("ai_enabled", false),
    db.auth.getClaims(),
    db.rpc("owner_user_activity", {}),
  ]);
  if (!beta || users.error || invites.error || access.error) return null;
  const linked = new Set(beta.candidates.flatMap((c) => (c.accountEmail ? [c.accountEmail.toLowerCase()] : [])));
  const ids = (users.data ?? []).filter((u) => u.email && linked.has(u.email.toLowerCase())).map((u) => u.user_id);
  let inApp: InAppFeedback[] = [];
  if (ids.length) {
    const fb = await db.from("feedback").select("id, message, path, created_at, user_id").is("deleted_at", null).in("user_id", ids).order("created_at", { ascending: false });
    if (fb.error) return null;
    inApp = fb.data.map((f) => ({ id: f.id, userId: f.user_id, message: f.message, path: f.path, createdAt: f.created_at }));
  }
  return {
    ...beta,
    invites: invites.data ?? [],
    users: users.data ?? [],
    activity: activity.error ? null : activity.data ?? [],
    aiOff: (access.data ?? []).map((a) => a.user_id),
    me: claims.data?.claims?.sub ?? null,
    accounts: betaAccounts(invites.data ?? [], users.data ?? [], inApp),
  };
}
