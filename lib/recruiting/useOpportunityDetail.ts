"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { ClosureReason, OpportunityStage, StatusRow } from "@/lib/opportunity/OpportunityV1";
import { statusStage } from "@/lib/opportunity/statusStage";
import type { JobTarget } from "@/lib/resumeData";
import { useDataChanged } from "@/lib/undo";
import { loadStageChoices, type StageChoice } from "./loadStageChoices";
import { statusHistory, type HistoryEntry } from "./statusHistory";

export interface OpportunityDetail {
  stage: OpportunityStage | null;
  closureReason: ClosureReason | null;
  savedOn: string | null;
  /** The linked reminder (public.reminders): the application's, else its to-apply row's (contract §1). */
  nextActionId: string | null;
  history: HistoryEntry[];
  /** Every status with its stage, for the status pickers: live ones only, in the user's order. */
  statuses: { name: string; stage: OpportunityStage | null }[];
}

/**
 * What the job page adds to the job itself: its stage (computed here with the 9A adapter, since
 * the stage SQL may not be on the database yet), the day it was saved, its next action's
 * reminder id and its status history from the actions log. Null with `failed` when any read fails.
 */
export function useOpportunityDetail(target: JobTarget | null) {
  const [data, setData] = useState<OpportunityDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const kind = target?.kind;
  const id = target?.id;
  const status = target?.status ?? null;
  const date = target?.date ?? null;

  const reload = useCallback(async () => {
    if (!kind || !id) return;
    const db = createClient();
    const [statusRes, choices] = await Promise.all([
      db.from("application_statuses").select("id, name, key, deleted_at").order("position").order("id"),
      loadStageChoices(),
    ]);
    if (statusRes.error || !choices) return setFailed(true);
    const statuses: StatusRow[] = statusRes.data;
    const stages: StageChoice[] = choices;
    const picker = statuses.filter((s) => s.deleted_at === null).map((s) => ({ name: s.name, stage: statusStage(s.name, statuses, stages).stage }));

    if (kind === "reminder") {
      const own = await db.from("application_reminders").select("reminder_id").eq("id", id).maybeSingle();
      if (own.error) return setFailed(true);
      setFailed(false);
      setData({
        stage: "saved", closureReason: null, savedOn: date, nextActionId: own.data?.reminder_id ?? null,
        history: statusHistory({ savedOn: date, appliedOn: null, actions: [], renames: [] }), statuses: picker,
      });
      return;
    }

    const [app, toApply, actions] = await Promise.all([
      db.from("applications").select("reminder_id").eq("id", id).maybeSingle(),
      // The earliest to-apply row linked to it, removed or not: the opportunity's own record (contract §4).
      db.from("application_reminders").select("noted_date, reminder_id").eq("application_id", id)
        .order("created_at").order("id").limit(1).maybeSingle(),
      db.from("actions").select("created_at, tool, undone_at, before_status:before->>status, after_status:after->>status")
        .eq("table_name", "applications").eq("row_id", id).order("created_at"),
    ]);
    if (app.error || toApply.error || actions.error) return setFailed(true);
    const rows = actions.data.map((a) => ({ ...a, before_status: a.before_status as string | null, after_status: a.after_status as string | null }));

    // Renames log one application_statuses row in the same transaction as the applications rows they rewrite.
    let renames: { created_at: string; before_name: string | null; after_name: string | null }[] = [];
    const changed = rows.filter((a) => a.before_status !== null && a.before_status !== a.after_status);
    if (changed.length) {
      const r = await db.from("actions").select("created_at, before_name:before->>name, after_name:after->>name")
        .eq("table_name", "application_statuses").gte("created_at", changed[0].created_at).lte("created_at", changed[changed.length - 1].created_at);
      if (r.error) return setFailed(true);
      renames = r.data.map((x) => ({ created_at: x.created_at, before_name: x.before_name as string | null, after_name: x.after_name as string | null }));
    }

    const savedOn = toApply.data?.noted_date ?? null;
    setFailed(false);
    setData({
      ...(status ? statusStage(status, statuses, stages) : { stage: null, closureReason: null }),
      savedOn,
      nextActionId: app.data?.reminder_id ?? toApply.data?.reminder_id ?? null,
      history: statusHistory({ savedOn, appliedOn: date, actions: rows, renames }),
      statuses: picker,
    });
  }, [kind, id, status, date]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, failed, reload };
}
