"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { addDays, fromISO } from "../date";
import type { MetricPeriod, SpecialistModule } from "./PeriodMetrics";

/** A logical day's start as an instant: 04:00 on this device's clock (lib/date.ts's 4am rule). */
const dayStarts = (day: string) => {
  const d = fromISO(day);
  d.setHours(4);
  return d.toISOString();
};

/**
 * A specialist tracker's rows dated in the period: LeetCode's log, the mocks' notes of their kind
 * (by logical_date), or Behavioral's mock rounds, which have no logical date, by when they were
 * made. Null when the read fails.
 */
export async function specialistCount(db: SupabaseClient<Database>, m: SpecialistModule, period: MetricPeriod): Promise<number | null> {
  if (m === "behavioral") {
    const { count, error } = await db.from("mock_sessions").select("id", { count: "exact", head: true })
      .is("deleted_at", null).gte("created_at", dayStarts(period.from)).lt("created_at", dayStarts(addDays(period.to, 1)));
    return error ? null : count ?? 0;
  }
  const q = m === "leetcode"
    ? db.from("leetcode_log").select("id", { count: "exact", head: true })
    : db.from("notes").select("id", { count: "exact", head: true }).eq("kind", m);
  const { count, error } = await q.is("deleted_at", null).gte("logical_date", period.from).lte("logical_date", period.to);
  return error ? null : count ?? 0;
}
