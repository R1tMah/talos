"use client";

import { createClient } from "@/utils/supabase/client";
import { pageAll } from "../pageAll";
import type { DuplicateCandidate } from "./findDuplicateOpportunities";

/**
 * Every live application and open to-apply row (one not linked to a live application, as
 * open_application_reminders has it, which lacks the link), for the Add opportunity sheet's
 * duplicate check. Null when a read fails.
 */
export async function loadDuplicateCandidates(): Promise<DuplicateCandidate[] | null> {
  const db = createClient();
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
