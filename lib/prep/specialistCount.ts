"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import type { MetricPeriod, SpecialistModule } from "./PeriodMetrics";

/** A specialist tracker's rows dated in the period: LeetCode's log, or the mocks' notes of their kind. Null when the read fails. */
export async function specialistCount(db: SupabaseClient<Database>, m: SpecialistModule, period: MetricPeriod): Promise<number | null> {
  const q = m === "leetcode"
    ? db.from("leetcode_log").select("id", { count: "exact", head: true })
    : db.from("notes").select("id", { count: "exact", head: true }).eq("kind", m);
  const { count, error } = await q.is("deleted_at", null).gte("logical_date", period.from).lte("logical_date", period.to);
  return error ? null : count ?? 0;
}
