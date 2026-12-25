"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { logicalToday } from "../date";
import { loadInterviewEvents } from "../interviews/loadInterviewEvents";
import type { ClosureReason, OpportunityStage } from "../opportunity/OpportunityV1";
import type { RecruitingLoad } from "../recruiting/RecruitingLoad";
import { loadPrepLog } from "./loadPrepLog";
import type { MetricPeriod, PeriodMetrics, SpecialistModule } from "./PeriodMetrics";
import { metricsForPeriod } from "./metricsForPeriod";
import { specialistCount } from "./specialistCount";

/**
 * Effort and outcomes for one period. `modules`: the specialist trackers the user has on (the
 * caller knows; only those are counted and shown). LeetCode counts leetcode_log rows, the mocks
 * count notes of their kind, all by logical_date in the period. Nothing is written.
 */
export async function loadPeriodMetrics(
  period: MetricPeriod,
  modules: readonly SpecialistModule[],
  { today = logicalToday() }: { today?: string } = {},
  db: SupabaseClient<Database> = createClient(),
): Promise<RecruitingLoad<PeriodMetrics>> {
  const count = async (m: SpecialistModule) => {
    const n = await specialistCount(db, m, period);
    return n == null ? null : [m, n] as const;
  };
  const [events, log, opps, counts] = await Promise.all([
    loadInterviewEvents({ today }, db),
    loadPrepLog(period, db),
    db.from("opportunities_v1").select("stage, closure_reason, applied_on"),
    Promise.all(modules.map(count)),
  ]);
  if (events.status === "unavailable" || log.status === "unavailable") return { status: "unavailable" };
  if (events.status === "failed") return events;
  if (log.status === "failed") return log;
  if (opps.error || !opps.data) return { status: "failed", reason: "Couldn't read opportunities_v1." };
  if (counts.some((c) => c == null)) return { status: "failed", reason: "Couldn't read a specialist tracker's count." };
  return {
    status: "ready",
    data: metricsForPeriod({
      period,
      today,
      entries: log.data.entries,
      events: events.data,
      opportunities: opps.data.map((o) => ({ stage: o.stage as OpportunityStage | null, closureReason: o.closure_reason as ClosureReason | null, appliedOn: o.applied_on })),
      specialist: Object.fromEntries(counts.filter((c) => c != null)),
    }),
  };
}
