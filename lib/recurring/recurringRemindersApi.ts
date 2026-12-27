"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "../database.types";
import { announceWrite, dataChanged } from "../undo";
import type { RecurringSchedule } from "./RecurringSchedule";

export type RecurringResult = { status: "saved" } | { status: "not_found" } | { status: "failed" };

function parse(res: { data: Json | null; error: unknown }): RecurringResult {
  const out = res.data as { status?: string; row?: Json; action_id?: string; action_ids?: string[] } | null;
  if (res.error || !out) return { status: "failed" };
  // A save whose day is today also made today's reminder: one Undo takes both back.
  announceWrite("recurring_reminders", out);
  if (out.status === "saved") dataChanged();
  return out.status === "saved" || out.status === "not_found" ? { status: out.status } : { status: "failed" };
}

// The functions take null for the fields a schedule doesn't use; generated arg types don't say so.
const fields = (s: RecurringSchedule) => ({
  p_repeats: s.repeats,
  p_weekdays: (s.repeats === "weekly" ? s.weekdays : null) as number[],
  p_month: (s.repeats === "yearly" ? s.month : null) as number,
  p_month_day: (s.repeats === "monthly" || s.repeats === "yearly" ? s.monthDay : null) as number,
});

/** Writes go through the database functions, which log an actions row (Undo). The body is saved exactly. */
export const recurringRemindersApi = {
  add: async (body: string, schedule: RecurringSchedule, start: string) =>
    parse(await createClient().rpc("add_recurring_reminder", { p_body: body, p_start: start, ...fields(schedule) })),
  update: async (id: string, body: string, schedule: RecurringSchedule, start: string) =>
    parse(await createClient().rpc("update_recurring_reminder", { p_id: id, p_body: body, p_start: start, ...fields(schedule) })),
  remove: async (id: string) => parse(await createClient().rpc("delete_recurring_reminder", { p_id: id })),
};
