import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { pageAll } from "../pageAll";
import type { DuplicateCandidate } from "./DuplicateCandidate";

/**
 * Every live application and open to-apply row (one not linked to a live application, as
 * open_application_reminders has it, which lacks the link), read as whoever `db` acts for, so
 * RLS scopes it. Paged: a missed row would be a missed duplicate. Null when a read fails.
 */
export async function loadDuplicateCandidates(db: SupabaseClient<Database>): Promise<DuplicateCandidate[] | null> {
  const [apps, rems] = await Promise.all([
    pageAll(
      (after, size) => {
        const q = db.from("applications").select("id, company, position, posting_url").is("deleted_at", null).order("id").limit(size);
        return after ? q.gt("id", after) : q;
      },
      (r) => r.id,
    ),
    pageAll(
      (after, size) => {
        const q = db.from("application_reminders").select("id, company, position, posting_url, application_id").is("deleted_at", null).order("id").limit(size);
        return after ? q.gt("id", after) : q;
      },
      (r) => r.id,
    ),
  ]);
  if (!apps || !rems) return null;
  const live = new Set(apps.map((a) => a.id));
  return [
    ...apps.map((a) => ({ kind: "application" as const, id: a.id, company: a.company, position: a.position, link: a.posting_url })),
    ...rems
      .filter((r) => !r.application_id || !live.has(r.application_id))
      .map((r) => ({ kind: "reminder" as const, id: r.id, company: r.company, position: r.position, link: r.posting_url })),
  ];
}
