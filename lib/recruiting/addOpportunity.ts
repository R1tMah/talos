"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "../database.types";
import { jobsApi, type JobResult, type NewJob } from "../jobsApi";
import { announceWrite, dataChanged } from "../undo";
import { saveOpportunityDetails } from "./saveOpportunityDetails";

export interface NewOpportunity extends NewJob {
  notes: string;
  location: string;
  employmentType: string;
}

/** What didn't save after the job itself did: the job is kept either way. */
export type Leftover = "note" | "details" | "details_unavailable";

export type AddOpportunityResult = Exclude<JobResult, { status: "saved" }> | { status: "saved"; kind: "application" | "reminder"; id: string; leftovers: Leftover[] };

/**
 * The Add opportunity sheet's save: the job (add_job), then its note and its location and
 * employment type, each only when filled in, so a database without opportunity_details still
 * adds jobs. One Undo toast takes back everything that saved. A later write failing never
 * loses the job: it comes back in `leftovers` for the sheet to say so.
 */
export async function addOpportunity(o: NewOpportunity): Promise<AddOpportunityResult> {
  const job = await jobsApi.add(o, { quiet: true });
  if (job.status !== "saved") return job;

  const actions = [job.actionId].filter((x): x is string => !!x);
  const leftovers: Leftover[] = [];

  if (o.notes.trim()) {
    const { data, error } = await createClient().rpc("add_job_attachment", {
      p_application_id: job.kind === "application" ? job.id : null,
      p_reminder_id: job.kind === "reminder" ? job.id : null,
      p_kind: "note",
      p_text: o.notes,
    });
    const out = data as { status?: string; action_id?: string | null } | null;
    if (!error && out?.status === "saved") {
      if (out.action_id) actions.push(out.action_id);
    } else leftovers.push("note");
  }

  if (o.location.trim() || o.employmentType.trim()) {
    const d = await saveOpportunityDetails(job.id, { location: o.location, employmentType: o.employmentType });
    if (d.status === "saved") {
      if (d.actionId) actions.push(d.actionId);
    } else leftovers.push(d.status === "unavailable" ? "details_unavailable" : "details");
  }

  if (actions.length) {
    announceWrite(job.kind === "application" ? "applications" : "application_reminders", {
      row: job.row as Json, action_id: actions[actions.length - 1], action_ids: actions,
    });
  }
  dataChanged();
  return { status: "saved", kind: job.kind, id: job.id, leftovers };
}
