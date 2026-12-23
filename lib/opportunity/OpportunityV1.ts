// Recruiting contract v1 (docs/recruiting/opportunity-contract.md): one opportunity across its
// whole lifecycle, read over applications and to-apply rows. Types only; opportunitiesFrom
// builds them, the same way the opportunities_v1 view does in SQL.

import type { Database } from "../database.types";

type Tables = Database["public"]["Tables"];

/**
 * Where an opportunity is now. 'saved' is a to-apply row not yet applied; the rest come from
 * the application's status. Not a sequence: any stage can follow any other.
 */
export type OpportunityStage = "saved" | "applied" | "assessment" | "interview" | "offer" | "closed";

/** Why a closed opportunity closed. Only a closed stage has one. */
export type ClosureReason = "rejected" | "withdrawn" | "accepted" | "no_response";

export interface OpportunityV1 {
  /** The ID of the record that first captured it: its to-apply row's, else its application's. Never changes. */
  id: string;
  organization: string;
  role: string;
  /** The posting's link, or null. */
  link: string | null;
  description: string | null;
  /** Not stored yet in v1: always null until a later builder adds them. */
  location: string | null;
  employmentType: string | null;
  /** When it was saved: the to-apply row's date, else the application date. */
  capturedOn: string;
  appliedOn: string | null;
  /** The user's own status, exactly as stored. Null while saved. */
  statusLabel: string | null;
  /** Null when the status has no stage: a custom one the user hasn't classified, or free text. */
  stage: OpportunityStage | null;
  closureReason: ClosureReason | null;
  applicationId: string | null;
  toApplyId: string | null;
  /** The reminder (public.reminders) set as its next action, if any. */
  nextActionReminderId: string | null;
}

export type ApplicationRow = Pick<
  Tables["applications"]["Row"],
  "id" | "created_at" | "deleted_at" | "company" | "position" | "applied_date" | "status" | "posting_url" | "job_description" | "reminder_id"
>;
export type ToApplyRow = Pick<
  Tables["application_reminders"]["Row"],
  "id" | "created_at" | "deleted_at" | "company" | "position" | "noted_date" | "application_id" | "posting_url" | "job_description" | "reminder_id"
>;
export type StatusRow = Pick<Tables["application_statuses"]["Row"], "id" | "name" | "key" | "deleted_at">;
export type StageRow = Pick<Tables["application_status_stages"]["Row"], "status_id" | "stage" | "closure_reason" | "deleted_at">;

/** Everything the adapter reads, all rows of each table (removed ones included). */
export interface RecruitingRows {
  applications: readonly ApplicationRow[];
  toApply: readonly ToApplyRow[];
  statuses: readonly StatusRow[];
  stages: readonly StageRow[];
}
