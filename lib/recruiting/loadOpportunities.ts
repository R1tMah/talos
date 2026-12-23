import { createClient } from "@/utils/supabase/client";
import type { ListRow } from "../ownerLists";
import { opportunitiesFrom } from "../opportunity/opportunitiesFrom";
import { pageAll } from "../pageAll";
import { loadStageChoices } from "./loadStageChoices";
import type { OpportunityRow } from "./OpportunityRow";

export interface LoadedOpportunities {
  rows: OpportunityRow[];
  /** The status list, removed ones too, in the user's order: the status picker and pill colours. */
  statuses: ListRow[];
}

/**
 * Every live opportunity, from the four reads the adapter needs, made at once. Job descriptions
 * and links are left out (long; the job's page reads them). To-apply rows come live, plus removed
 * ones that were applied: an application's opportunity ID is the earliest linked one, removed or
 * not. Null when any read fails.
 */
export async function loadOpportunities(): Promise<LoadedOpportunities | null> {
  const db = createClient();
  const [applications, toApply, statuses, stages] = await Promise.all([
    pageAll(
      (after, size) => {
        const q = db.from("applications")
          .select("id, created_at, deleted_at, company, position, applied_date, status, reminder_id, resume_name")
          .is("deleted_at", null).order("id").limit(size);
        return after ? q.gt("id", after) : q;
      },
      (r) => r.id,
    ),
    pageAll(
      (after, size) => {
        const q = db.from("application_reminders")
          .select("id, created_at, deleted_at, company, position, noted_date, application_id, reminder_id")
          .or("deleted_at.is.null,application_id.not.is.null").order("id").limit(size);
        return after ? q.gt("id", after) : q;
      },
      (r) => r.id,
    ),
    db.from("application_statuses").select("id, name, key, deleted_at").order("position").order("id"),
    loadStageChoices(),
  ]);
  if (!applications || !toApply || statuses.error || !stages) return null;

  const blank = { posting_url: null, job_description: null };
  const opportunities = opportunitiesFrom({
    applications: applications.map((a) => ({ ...a, ...blank })),
    toApply: toApply.map((r) => ({ ...r, ...blank })),
    statuses: statuses.data,
    stages,
  });
  const apps = new Map(applications.map((a) => [a.id, a]));
  const toApplyById = new Map(toApply.map((r) => [r.id, r]));
  return {
    rows: opportunities.map((o) => {
      const app = o.applicationId ? apps.get(o.applicationId) : undefined;
      return {
        ...o,
        resumeName: app?.resume_name ?? null,
        created: app?.created_at ?? toApplyById.get(o.toApplyId!)?.created_at ?? "",
      };
    }),
    statuses: statuses.data.map((s) => ({ id: s.id, name: s.name, key: s.key, removed: s.deleted_at != null })),
  };
}
