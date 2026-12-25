"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../database.types";
import { countRecruiting } from "./countRecruiting";
import { readRecruitingRecords } from "./readRecruitingRecords";
import { recruitingPeriods } from "./recruitingPeriods";
import type { RecruitingCounts } from "./RecruitingCounts";

/** Home's recruiting numbers, and each application's status for the by-status rows. Throws when a read fails. */
export async function loadRecruitingCounts(today: string, db: SupabaseClient<Database>): Promise<{ counts: RecruitingCounts; statuses: string[] }> {
  const { week, month } = recruitingPeriods(today);
  const prep = { from: week.from < month.from ? week.from : month.from, to: week.to > month.to ? week.to : month.to };
  const { statuses, ...records } = await readRecruitingRecords(db, today, prep);
  return { counts: countRecruiting({ today, ...records }), statuses };
}
