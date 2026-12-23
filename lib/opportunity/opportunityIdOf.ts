import type { RecruitingRows } from "./OpportunityV1";

const earliest = <T extends { created_at: string; id: string }>(rows: T[]) =>
  rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0];

/**
 * Any application or to-apply id → its opportunity's ID, as public.opportunity_id() gives it;
 * null for an id that's neither. An application's is the earliest to-apply row linked to it,
 * removed or not, else its own. A to-apply row's is its live application's, else its own.
 */
export function opportunityIdOf(recordId: string, rows: Pick<RecruitingRows, "applications" | "toApply">): string | null {
  const ofApplication = (id: string) => earliest(rows.toApply.filter((r) => r.application_id === id))?.id ?? id;
  if (rows.applications.some((a) => a.id === recordId)) return ofApplication(recordId);
  const t = rows.toApply.find((r) => r.id === recordId);
  if (!t) return null;
  const app = rows.applications.find((a) => a.id === t.application_id && a.deleted_at === null);
  return app ? ofApplication(app.id) : t.id;
}
