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
    const q = m === "leetcode"
      ? db.from("leetcode_log").select("id", { count: "exact", head: true })
      : db.from("notes").select("id", { count: "exact", head: true }).eq("kind", m);
    const { count: n, error } = await q.is("deleted_at", null).gte("logical_date", period.from).lte("logical_date", period.to);
    return error ? null : [m, n ?? 0] as const;
  };
  const [events, log, opps, counts] = await Promise.all([
    loadInterviewEvents({ today }, db),
    loadPrepLog(period, db),
    db.from("opportunities_v1").select("stage, closure_reason"),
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
      entries: log.data.entries,
      events: events.data,
      opportunities: opps.data.map((o) => ({ stage: o.stage as OpportunityStage | null, closureReason: o.closure_reason as ClosureReason | null })),
      specialist: Object.fromEntries(counts.filter((c) => c != null)),
    }),
  };
}
