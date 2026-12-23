import type { OpportunityV1, RecruitingRows } from "./OpportunityV1";
import { opportunityIdOf } from "./opportunityIdOf";
import { statusStage } from "./statusStage";

/**
 * Every live opportunity, as the opportunities_v1 view reads them: each live application (with
 * the to-apply row it came from), then each live to-apply row not yet applied. Removed records
 * are left out. Nothing is rewritten: a status stays the user's word, and one with no stage
 * gets none.
 */
export function opportunitiesFrom(rows: RecruitingRows): OpportunityV1[] {
  const applied: OpportunityV1[] = rows.applications
    .filter((a) => a.deleted_at === null)
    .map((a) => {
      const id = opportunityIdOf(a.id, rows)!;
      const from = rows.toApply.find((r) => r.id === id) ?? null;
      return {
        id,
        organization: a.company,
        role: a.position,
        link: a.posting_url ?? from?.posting_url ?? null,
        description: a.job_description ?? from?.job_description ?? null,
        location: null,
        employmentType: null,
        capturedOn: from?.noted_date ?? a.applied_date,
        appliedOn: a.applied_date,
        statusLabel: a.status,
        ...statusStage(a.status, rows.statuses, rows.stages),
        applicationId: a.id,
        toApplyId: from?.id ?? null,
        nextActionReminderId: a.reminder_id ?? from?.reminder_id ?? null,
      };
    });
  const live = new Set(rows.applications.filter((a) => a.deleted_at === null).map((a) => a.id));
  const saved: OpportunityV1[] = rows.toApply
    .filter((r) => r.deleted_at === null && !(r.application_id && live.has(r.application_id)))
    .map((r) => ({
      id: r.id,
      organization: r.company,
      role: r.position,
      link: r.posting_url,
      description: r.job_description,
      location: null,
      employmentType: null,
      capturedOn: r.noted_date,
      appliedOn: null,
      statusLabel: null,
      stage: "saved",
      closureReason: null,
      applicationId: null,
      toApplyId: r.id,
      nextActionReminderId: r.reminder_id,
    }));
  return [...applied, ...saved];
}
