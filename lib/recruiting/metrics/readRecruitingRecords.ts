"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../database.types";
import { eventsFrom } from "../../interviews/eventsFrom";
import type { InterviewEvent } from "../../interviews/InterviewEvent";
import { loadInterviewEvents } from "../../interviews/loadInterviewEvents";
import type { ClosureReason, OpportunityStage } from "../../opportunity/OpportunityV1";
import type { MetricPeriod } from "../../prep/PeriodMetrics";
import type { PrepEntry } from "../../prep/PrepEntry";
import { loadPrepLog } from "../../prep/loadPrepLog";
import type { CountedOpportunity } from "./RecruitingCounts";

/**
 * The records every recruiting count reads, one way for Home and the overview. Throws when a read
 * fails. On a database without 9E's tables, callbacks still count as events, by the same rule
 * SQL's callback_default_status uses (eventStatusOf), and preparation is null. `prep` limits the
 * preparation log to the days counted.
 */
export async function readRecruitingRecords(db: SupabaseClient<Database>, today: string, prep: MetricPeriod): Promise<{
  opportunities: CountedOpportunity[];
  statuses: string[];
  events: InterviewEvent[];
  prepEntries: PrepEntry[] | null;
}> {
  const [opps, loaded, log] = await Promise.all([
    db.from("opportunities_v1").select("stage, closure_reason, applied_on, application_id, status_label"),
    loadInterviewEvents({ today }, db),
    loadPrepLog(prep, db),
  ]);
  if (opps.error || !opps.data) throw new Error("Couldn't read opportunities_v1.");
  if (loaded.status === "failed" || log.status === "failed") throw new Error(loaded.status === "failed" ? loaded.reason : "Couldn't read the preparation log.");
  let events = loaded.status === "ready" ? loaded.data : null;
  if (!events) {
    const callbacks = await db.from("callbacks").select("*").is("deleted_at", null);
    if (callbacks.error || !callbacks.data) throw new Error("Couldn't read callbacks.");
    events = eventsFrom(callbacks.data, [], [], [], today);
  }
  return {
    opportunities: opps.data.map((o) => ({
      stage: o.stage as OpportunityStage | null,
      closureReason: o.closure_reason as ClosureReason | null,
      appliedOn: o.applied_on,
      applicationId: o.application_id,
    })),
    statuses: opps.data.filter((o) => o.application_id != null).map((o) => o.status_label ?? ""),
    events,
    prepEntries: log.status === "ready" ? log.data.entries : null,
  };
}
