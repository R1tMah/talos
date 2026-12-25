"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../database.types";
import { eventsFrom } from "../../interviews/eventsFrom";
import { loadInterviewEvents } from "../../interviews/loadInterviewEvents";
import type { ClosureReason, OpportunityStage } from "../../opportunity/OpportunityV1";
import { loadPrepLog } from "../../prep/loadPrepLog";
import { countRecruiting } from "./countRecruiting";
import { recruitingPeriods } from "./recruitingPeriods";
import type { RecruitingCounts } from "./RecruitingCounts";

/**
 * Home's recruiting numbers, and each application's status for the by-status rows. Throws when a
 * read fails. On a database without 9E's tables, callbacks still count as events, by the same
 * rule SQL's callback_default_status uses (eventStatusOf), and preparation is null.
 */
export async function loadRecruitingCounts(today: string, db: SupabaseClient<Database>): Promise<{ counts: RecruitingCounts; statuses: string[] }> {
  const { week, month } = recruitingPeriods(today);
  const [opps, loaded, prep] = await Promise.all([
    db.from("opportunities_v1").select("stage, closure_reason, applied_on, application_id, status_label"),
    loadInterviewEvents({ today }, db),
    loadPrepLog({ from: week.from < month.from ? week.from : month.from, to: week.to > month.to ? week.to : month.to }, db),
  ]);
  if (opps.error || !opps.data) throw new Error("Couldn't read opportunities_v1.");
  if (loaded.status === "failed" || prep.status === "failed") throw new Error(loaded.status === "failed" ? loaded.reason : "Couldn't read the preparation log.");
  let events = loaded.status === "ready" ? loaded.data : null;
  if (!events) {
    const callbacks = await db.from("callbacks").select("*").is("deleted_at", null);
    if (callbacks.error || !callbacks.data) throw new Error("Couldn't read callbacks.");
    events = eventsFrom(callbacks.data, [], [], [], today);
  }
  const opportunities = opps.data.map((o) => ({
    stage: o.stage as OpportunityStage | null,
    closureReason: o.closure_reason as ClosureReason | null,
    appliedOn: o.applied_on,
    applicationId: o.application_id,
  }));
  return {
    counts: countRecruiting({ today, opportunities, events, prepEntries: prep.status === "ready" ? prep.data.entries : null }),
    statuses: opps.data.filter((o) => o.application_id != null).map((o) => o.status_label ?? ""),
  };
}
