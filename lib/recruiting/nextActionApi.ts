"use client";

import { createClient } from "@/utils/supabase/client";
import { generalRemindersApi } from "@/lib/generalReminders";
import type { JobTarget } from "@/lib/resumeData";
import { dataChanged, revertAll, showToast } from "@/lib/undo";
import type { NextAction } from "./useNextAction";

type Result = { status: "saved" } | { status: "failed" };

// The functions accept null for "no due date"; generated arg types don't say so.
const orNull = (v: string | null) => v as string;

/** A job's next action: an ordinary reminder (public.reminders), linked from the job's reminder_id. */
export const nextActionApi = {
  /**
   * A new reminder, linked to the job. Two logged writes (add_reminder, then extension_link_job,
   * the link the extension uses), so one Undo takes back both: the link first, then the reminder.
   */
  set: async (job: Pick<JobTarget, "kind" | "id">, body: string, due: string | null, today: string): Promise<Result> => {
    const db = createClient();
    const added = await db.rpc("add_reminder", { p_body: body, p_due: orNull(due), p_date: today });
    const out = added.data as { status?: string; row?: { id?: string }; action_id?: string } | null;
    if (added.error || out?.status !== "saved" || !out.row?.id || !out.action_id) return { status: "failed" };
    // Not in the generated types (they leave out the extension's functions); granted to authenticated.
    // Called in place: rpc read off the client into a variable loses its `this`.
    const linked = await (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>)("extension_link_job", {
      p_kind: job.kind === "application" ? "application" : "to_apply", p_id: job.id, p_url: null, p_reminder_id: out.row.id, p_tool: "manual",
    });
    if (linked.error || typeof linked.data !== "string") {
      // Don't leave a stray reminder on the Reminders banner when the link didn't take.
      await db.rpc("undo_action", { p_action_id: out.action_id });
      return { status: "failed" };
    }
    const link = linked.data;
    dataChanged();
    showToast({ text: `Next action set: ${body}`, action: { label: "Undo", run: () => void revertAll([link, out.action_id!], link, `next action: ${body}`) } });
    return { status: "saved" };
  },
  /** Changes the reminder's words or date (update_reminder, its own Undo). */
  change: (r: NextAction, body: string, due: string | null) => generalRemindersApi.update(r.id, body, due, r.surface),
  complete: (r: NextAction) => generalRemindersApi.complete(r.id),
};
