"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { logicalToday } from "../date";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { RecruitingLoad } from "../recruiting/RecruitingLoad";
import { eventsFrom } from "./eventsFrom";
import type { InterviewEvent } from "./InterviewEvent";

/**
 * Every live callback as an event, dated newest first (undated last), with its event row,
 * history and opportunity (one job's: eventsOfOpportunity). `today` decides how an old callback
 * with no event row reads (eventStatusOf).
 */
export async function loadInterviewEvents(
  { today = logicalToday() }: { today?: string } = {},
  db: SupabaseClient<Database> = createClient(),
): Promise<RecruitingLoad<InterviewEvent[]>> {
  const [callbacks, events, changes, opps] = await Promise.all([
    db.from("callbacks").select("*").is("deleted_at", null)
      .order("logical_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    db.from("interview_events").select("*").is("deleted_at", null),
    db.from("interview_event_changes").select("*").is("deleted_at", null),
    db.rpc("interview_event_opportunities"),
  ]);
  if ([events.error, changes.error, opps.error].some(isMissingDbObject)) return { status: "unavailable" };
  if (callbacks.error || !callbacks.data) return { status: "failed", reason: "Couldn't read callbacks." };
  if (events.error || !events.data) return { status: "failed", reason: "Couldn't read interview_events." };
  if (changes.error || !changes.data) return { status: "failed", reason: "Couldn't read interview_event_changes." };
  if (opps.error || !opps.data) return { status: "failed", reason: "Couldn't read interview_event_opportunities()." };
  return { status: "ready", data: eventsFrom(callbacks.data, events.data, changes.data, opps.data, today) };
}
