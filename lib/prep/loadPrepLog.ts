"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { RecruitingLoad } from "../recruiting/RecruitingLoad";
import type { PrepLog } from "./PrepEntry";
import { prepLogFrom } from "./prepLogFrom";

/** The activity types and the live entries, optionally only days in [from, to] (inclusive). */
export async function loadPrepLog(
  { from, to }: { from?: string; to?: string } = {},
  db: SupabaseClient<Database> = createClient(),
): Promise<RecruitingLoad<PrepLog>> {
  let q = db.from("prep_entries").select("*").is("deleted_at", null);
  if (from) q = q.gte("logical_date", from);
  if (to) q = q.lte("logical_date", to);
  const [types, entries] = await Promise.all([db.from("prep_activity_types").select("*").is("deleted_at", null), q]);
  if (isMissingDbObject(types.error) || isMissingDbObject(entries.error)) return { status: "unavailable" };
  if (types.error || !types.data) return { status: "failed", reason: "Couldn't read prep_activity_types." };
  if (entries.error || !entries.data) return { status: "failed", reason: "Couldn't read prep_entries." };
  return { status: "ready", data: prepLogFrom(types.data, entries.data) };
}
