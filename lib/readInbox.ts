import type { SupabaseClient } from "@supabase/supabase-js";
import { statusOf } from "./applicationStatuses";
import { isEmailKind, type PendingUpdate } from "./inbox";
import { loadOwnerList } from "./loadOwnerList";
import { findCaptureDuplicates } from "./capture/findCaptureDuplicates";
import { loadDuplicateCandidates } from "./capture/loadDuplicateCandidates";
import type { Database } from "./database.types";

export type InboxRead = { status: "signed_out" } | { status: "failed" } | { status: "ok"; items: PendingUpdate[] };

/**
 * The inbox banner's read. The banner sits in the root layout, so it also mounts on /login:
 * signed out, the table refuses the read ("permission denied"), which is no failure. Only a
 * signed-in read that errors is "failed".
 */
export async function readInbox(db: SupabaseClient<Database>): Promise<InboxRead> {
  const { data: auth } = await db.auth.getSession();
  if (!auth.session) return { status: "signed_out" };
  const { data, error } = await db.from("pending_inbox_updates")
    .select("id, kind, company, role, email_date, subject, sender, application_id, proposed_status").order("created_at");
  if (error || !data) return { status: "failed" };
  const found = data.filter((u): u is PendingUpdate => isEmailKind(u.kind));
  // The scan proposes a starting status by its old name; "Yes" applies the owner's name for it, so the banner says that.
  const statuses = found.length ? await loadOwnerList(db, "status") : null;
  // An update that would add an application is checked like any other capture (contract §3), now,
  // against what's tracked now. Null when the read failed: the banner says it couldn't check.
  const adds = found.some((u) => !u.application_id);
  const candidates = adds ? await loadDuplicateCandidates(db) : null;
  return {
    status: "ok",
    items: found.map((u) => ({
      ...u,
      proposed_status: statuses ? statusOf(u.proposed_status, statuses) ?? u.proposed_status : u.proposed_status,
      ...(u.application_id ? {} : { duplicates: candidates ? findCaptureDuplicates({ employer: u.company, role: u.role ?? "", url: "" }, candidates) : null }),
    })),
  };
}
