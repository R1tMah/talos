"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../../database.types";
import type { MetricPeriod, SpecialistModule } from "../../prep/PeriodMetrics";
import { specialistCount } from "../../prep/specialistCount";
import { periodCounts } from "./periodCounts";
import type { PeriodCounts } from "./RecruitingCounts";
import { readRecruitingRecords } from "./readRecruitingRecords";

/**
 * The Recruiting overview's summary for one period: the same records and the same count as
 * Home's rows, plus each specialist tracker in `modules` (the ones the user has on), counted by
 * logical_date as the Preparation summary counts them. Throws when a read fails.
 */
export async function loadPeriodCounts(
  period: MetricPeriod,
  modules: readonly SpecialistModule[],
  today: string,
  db: SupabaseClient<Database> = createClient(),
): Promise<PeriodCounts> {
  const count = async (m: SpecialistModule) => {
    const n = await specialistCount(db, m, period);
    if (n == null) throw new Error("Couldn't read a specialist tracker's count.");
    return [m, n] as const;
  };
  const [records, counts] = await Promise.all([readRecruitingRecords(db, today, period), Promise.all(modules.map(count))]);
  return periodCounts({ period, today, ...records, specialist: Object.fromEntries(counts) });
}
