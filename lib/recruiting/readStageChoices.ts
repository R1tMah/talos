import { createClient } from "@/utils/supabase/client";
import type { StageRow } from "../opportunity/OpportunityV1";
import { isMissingDbObject } from "./isMissingDbObject";

/**
 * The user's stage choices, every row (cleared and removed ones too, as the adapter expects).
 * `available` is false when the database doesn't have application_status_stages yet (the 9A
 * migration isn't applied there): no choices, so stages fall back to status keys, and nothing
 * can be chosen. Null on any other failure.
 */
export async function readStageChoices(): Promise<{ choices: StageRow[]; available: boolean } | null> {
  const { data, error } = await createClient().from("application_status_stages").select("status_id, stage, closure_reason, deleted_at");
  if (error) return isMissingDbObject(error) ? { choices: [], available: false } : null;
  return data ? { choices: data, available: true } : null;
}
