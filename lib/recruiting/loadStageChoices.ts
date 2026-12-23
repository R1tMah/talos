import { createClient } from "@/utils/supabase/client";
import type { StageRow } from "@/lib/opportunity/OpportunityV1";

/** The user's stage choice for one status (application_status_stages), as statusStage() takes it. */
export type StageChoice = StageRow;

/**
 * The user's stage choices, removed ones included. Before the 9A migration reaches a database
 * the table doesn't exist: that reads as no choices, so stages fall back to status keys. Any
 * other error is a real failure: null.
 */
export async function loadStageChoices(): Promise<StageChoice[] | null> {
  const { data, error } = await createClient().from("application_status_stages").select("status_id, stage, closure_reason, deleted_at");
  if (error) return error.code === "PGRST205" || error.code === "42P01" ? [] : null;
  return data;
}
