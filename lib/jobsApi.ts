"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { JobDetails } from "./jobDetails";
import { jobWrites } from "./jobWrites";
import type { JobTarget } from "./resumeData";
import { announceWrite, dataChanged } from "./undo";

export type JobResult =
  | { status: "saved"; kind: JobTarget["kind"]; id: string; row?: Json; actionId?: string | null }
  | { status: "conflict"; existingId: string | null }
  | { status: "invalid"; detail: string }
  | { status: "not_found" }
  | { status: "failed" };

/** The + sheet's new role. Not `applied`: a to-apply item. `link` is already checked (jobLink). */
export interface NewJob {
  company: string;
  position: string;
  link: string;
  jobDescription: string;
  date: string;
  applied: boolean;
  status: string;
}

type Out = { status?: string; kind?: string; detail?: string; row?: { id?: string }; existing?: { id?: string }; action_id?: string | null } | null;

const TABLE = { application: "applications", reminder: "application_reminders" } as const;

function result(res: { data: Json | null; error: unknown }, kind: JobTarget["kind"]): JobResult {
  const out = res.data as Out;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved" && out.row?.id) return { status: "saved", kind, id: out.row.id };
  if (out.status === "conflict") return { status: "conflict", existingId: out.existing?.id ?? null };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  if (out.status === "not_found") return { status: "not_found" };
  return { status: "failed" };
}

/** A write's jsonb, announced (Undo toast) and every open screen told, when it saved. */
function finish(table: string, res: { data: Json | null; error: unknown }, kind: JobTarget["kind"]): JobResult {
  const r = result(res, kind);
  if (r.status === "saved") {
    announceWrite(table, res.data as { row?: Json; action_id?: string | null });
    dataChanged();
  }
  return r;
}

export const jobsApi = {
  /**
   * One write (add_job), so one Undo takes back the role, its link and its job description.
   * `quiet`: no Undo toast or reload, for a caller that writes more and announces them all at once.
   */
  add: async (j: NewJob, { quiet = false } = {}): Promise<JobResult> => {
    const res = await createClient().rpc("add_job", {
      p_company: j.company, p_position: j.position, p_url: j.link, p_jd: j.jobDescription, p_date: j.date,
      p_applied: j.applied, p_status: j.status,
    });
    const kind = (res.data as Out)?.kind === "application" ? "application" : "reminder";
    if (!quiet) return finish(TABLE[kind], res, kind);
    const r = result(res, kind);
    const out = res.data as Out;
    return r.status === "saved" ? { ...r, row: out?.row as Json, actionId: out?.action_id ?? null } : r;
  },

  /**
   * The job page's Edit sheet. A to-apply item is one write. An application's own fields go
   * through update_application and its link through set_application_link, each only if it
   * changed; both under one Undo.
   */
  edit: async (
    target: Pick<JobTarget, "kind" | "id">, before: JobDetails, after: JobDetails, { quiet = false } = {},
  ): Promise<JobResult & { actionIds?: string[] }> => {
    const db = createClient();
    if (target.kind === "reminder") {
      const res = await db.rpc("update_application_reminder", {
        p_id: target.id, p_company: after.company, p_position: after.position, p_noted_date: after.date, p_url: after.link,
      });
      if (!quiet) return finish(TABLE.reminder, res, "reminder");
      const r = result(res, "reminder");
      const out = res.data as Out;
      return r.status === "saved" ? { ...r, row: out?.row as Json, actionIds: out?.action_id ? [out.action_id] : [] } : r;
    }

    const need = jobWrites(before, after);
    const done: { row?: Json; action_id?: string | null }[] = [];
    let last: JobResult = { status: "saved", kind: "application", id: target.id };
    if (need.details) {
      const res = await db.rpc("update_application", {
        p_id: target.id, p_company: after.company, p_position: after.position, p_applied_date: after.date,
        p_status: after.status ?? "", p_resume_name: (after.resume || null) as string,
      });
      last = result(res, "application");
      if (last.status === "saved") done.push(res.data as { row?: Json; action_id?: string | null });
    }
    if (need.link && last.status === "saved") {
      const res = await db.rpc("set_application_link", { p_id: target.id, p_url: after.link });
      last = result(res, "application");
      if (last.status === "saved") done.push(res.data as { row?: Json; action_id?: string | null });
    }
    const ids = done.map((d) => d.action_id).filter((x): x is string => !!x);
    // Quiet: what did save is still the caller's to announce, even when a later write failed.
    if (quiet) return last.status === "saved" ? { ...last, row: done[done.length - 1]?.row, actionIds: ids } : { ...last, actionIds: ids };
    if (ids.length) {
      announceWrite(TABLE.application, { row: done[done.length - 1].row, action_id: ids[ids.length - 1], action_ids: ids });
      dataChanged();
    }
    return last;
  },
};
