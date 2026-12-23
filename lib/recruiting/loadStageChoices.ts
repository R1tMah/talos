import { createClient } from "@/utils/supabase/client";
import type { StageChoice } from "./StageChoice";

/**
 * The user's stage choices, removed ones too (statusStage skips them). Until the 9A migration
 * reaches a database the table isn't there: that alone reads as no choices, so stages fall back
 * to the statuses' keys. Any other error is a real failure: null.
 */
export async function loadStageChoices(): Promise<StageChoice[] | null> {
  const { data, error } = await createClient()
    .from("application_status_stages")
    .select("status_id, stage, closure_reason, deleted_at");
  if (error) return error.code === "PGRST205" || error.code === "42P01" ? [] : null;
  return data;
}
